import { PDFCheckBox, PDFDropdown, PDFField, PDFFont, PDFForm, PDFName, PDFOptionList, PDFPage, PDFRef, PDFTextField, PDFWidgetAnnotation, popGraphicsState, pushGraphicsState, drawObject, translate, rotateInPlace } from 'pdf-lib';
import type { PDFDocument } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { pdfToView } from './coords';
import { stripUnsupportedChars } from './glyphs';
import type { FieldValue, PageGeom, ViewRect } from '../model/types';

export type FormField = {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'signature' | 'other';
  page: number;
  rect: ViewRect;
  options?: string[];
  value: FieldValue;
  // Text size in points for the on-screen input. The exporter draws the filled value at exactly this
  // size (see fieldSizes in applyFields), so what the input shows is what the PDF gets.
  fontSize: number;
  // /MaxLen of a text field; pdf-lib refuses to write a longer value.
  maxLen?: number;
};

type Annotation = {
  subtype?: string;
  fieldName?: string;
  fieldType?: string;
  fieldValue?: unknown;
  rect: number[];
  checkBox?: boolean;
  radioButton?: boolean;
  pushButton?: boolean;
  options?: { exportValue: string; displayValue: string }[];
  maxLen?: number;
  defaultAppearanceData?: { fontSize?: number };
  borderStyle?: { width?: number };
};

// Noto Sans ascender + |descender| per point (hhea 1069 + 293 over 1000 units), as pdf-lib measures it.
const NOTO_HEIGHT = 1.362;
const MIN_AUTO_SIZE = 4;

// /DA size 0 means "auto": pdf-lib then picks the largest whole size whose 1.2x line height fits
// inside the border and its 1 pt padding. We take that height-based size; the exporter is then told
// to use it, so a long value is clipped the same way on screen and in the PDF instead of shrunk.
export function fieldFontSize(daSize: number | undefined, height: number, borderWidth: number): number {
  if (daSize && daSize > 0) return daSize;
  const inner = height - 2 * (borderWidth + 1);
  return Math.max(MIN_AUTO_SIZE, Math.floor(inner / (1.2 * NOTO_HEIGHT)));
}

function classify(a: Annotation): FormField['type'] {
  if (a.fieldType === 'Tx') return 'text';
  if (a.fieldType === 'Ch') return 'dropdown';
  if (a.fieldType === 'Sig') return 'signature';
  // Radio groups and push buttons are not editable here; only plain checkboxes are.
  if (a.fieldType === 'Btn' && a.checkBox) return 'checkbox';
  return 'other';
}

export async function getFormFields(doc: PDFDocumentProxy, pages: PageGeom[]): Promise<FormField[]> {
  const out: FormField[] = [];
  for (let i = 0; i < doc.numPages; i++) {
    const geom = pages[i];
    if (!geom) continue;
    const annots = (await (await doc.getPage(i + 1)).getAnnotations()) as Annotation[];
    for (const a of annots) {
      if (a.subtype !== 'Widget' || !a.fieldName) continue;
      // The widget rect is in PDF user space; convert both corners and re-normalise, because
      // on rotated pages the corner that was bottom-left is no longer the view's top-left.
      const p = pdfToView({ x: a.rect[0], y: a.rect[1] }, geom);
      const q = pdfToView({ x: a.rect[2], y: a.rect[3] }, geom);
      const type = classify(a);
      const raw = a.fieldValue;
      const str = Array.isArray(raw) ? String(raw[0] ?? '') : raw == null ? '' : String(raw);
      const value: FieldValue = type === 'checkbox' ? str !== '' && str !== 'Off' : str;
      const rect = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) };
      out.push({
        name: a.fieldName,
        type,
        page: i,
        rect,
        ...(type === 'dropdown' ? { options: (a.options ?? []).map((o) => o.displayValue ?? o.exportValue) } : {}),
        value,
        fontSize: fieldFontSize(a.defaultAppearanceData?.fontSize, rect.h, a.borderStyle?.width ?? 1),
        ...(type === 'text' && a.maxLen && a.maxLen > 0 ? { maxLen: a.maxLen } : {}),
      });
    }
  }
  return out;
}

const isFilled = (v: FieldValue | undefined): boolean => v === true || (typeof v === 'string' && v.trim() !== '');

// pdf-lib only offers PDFForm.flatten(), which flattens every field. We must keep unfilled
// fields (including /Sig) live, so this mirrors the per-field body of pdf-lib 1.17.1's
// PDFForm.flatten for one field. findWidgetPage / findWidgetAppearanceRef are private, hence the
// typed cast; pdf-lib is pinned exactly in package.json so this cannot drift unnoticed.
type FormInternals = {
  findWidgetPage(w: PDFWidgetAnnotation): PDFPage;
  findWidgetAppearanceRef(f: PDFField, w: PDFWidgetAnnotation): PDFRef;
};

function flattenField(form: PDFForm, field: PDFField): void {
  const internals = form as unknown as FormInternals;
  for (const widget of field.acroField.getWidgets()) {
    const page = internals.findWidgetPage(widget);
    const widgetRef = internals.findWidgetAppearanceRef(field, widget);
    const xObjectKey = page.node.newXObject('FlatWidget', widgetRef);
    const rectangle = widget.getRectangle();
    page.pushOperators(
      pushGraphicsState(),
      translate(rectangle.x, rectangle.y),
      ...rotateInPlace({ ...rectangle, rotation: 0 }),
      drawObject(xObjectKey),
      popGraphicsState(),
    );
  }
  form.removeField(field);
}

type Write =
  | { kind: 'fill'; field: PDFField; apply: () => void }
  // The user emptied a value the PDF came with: write the empty value and keep the field live.
  | { kind: 'clear'; field: PDFField; apply: () => void };

// pdf-lib's setText throws past /MaxLen (counted in UTF-16 units, like an HTML input's maxLength).
// The input already stops there; this is the safety net, and it never splits a surrogate pair.
function fitMaxLen(text: string, max: number | undefined): string {
  if (max === undefined || text.length <= max) return text;
  let out = '';
  for (const ch of text) {
    if (out.length + ch.length > max) break;
    out += ch;
  }
  return out;
}

function planWrite(field: PDFField, v: FieldValue | undefined, fontBytes: Uint8Array): Write | null {
  if (v === undefined) return null; // never touched by the user; unknown names in `values` are never visited
  if (field instanceof PDFTextField && typeof v === 'string') {
    if (isFilled(v)) {
      // The warning promises unsupported characters are left out; drawing them would throw or show boxes.
      const text = fitMaxLen(stripUnsupportedChars(v, fontBytes), field.getMaxLength());
      return { kind: 'fill', field, apply: () => field.setText(text) };
    }
    return (field.getText() ?? '') !== '' ? { kind: 'clear', field, apply: () => field.setText('') } : null;
  }
  if (field instanceof PDFCheckBox && typeof v === 'boolean') {
    if (v) return { kind: 'fill', field, apply: () => field.check() };
    return field.isChecked() ? { kind: 'clear', field, apply: () => field.uncheck() } : null;
  }
  if ((field instanceof PDFDropdown || field instanceof PDFOptionList) && typeof v === 'string') {
    if (isFilled(v)) {
      // A stale value that is not one of the options would throw; leave such a field live.
      return field.getOptions().includes(v) ? { kind: 'fill', field, apply: () => field.select(v) } : null;
    }
    return field.getSelected().length > 0 ? { kind: 'clear', field, apply: () => field.clear() } : null;
  }
  return null; // radios, signatures, type/value mismatches are not written here
}

const TF = /\/([^\0\t\n\f\r ]+)[\0\t\n\f\r ]+(\d*\.\d+|\d+)[\0\t\n\f\r ]+Tf/g;

// pdf-lib takes the text size from the widget's /DA, else the field's, and auto-sizes on 0. Writing
// the size the input showed into both makes the flattened text exactly that size.
function withFontSize(da: string | undefined, size: number): string {
  const n = String(Math.round(size * 100) / 100);
  const matches = da ? [...da.matchAll(TF)] : [];
  const last = matches[matches.length - 1];
  if (!da || !last || last.index === undefined) return `${da ?? '0 g'} /Helv ${n} Tf`;
  return da.slice(0, last.index) + `/${last[1]} ${n} Tf` + da.slice(last.index + last[0].length);
}

function forceFontSize(field: PDFTextField | PDFDropdown | PDFOptionList, size: number): void {
  const fieldDa = field.acroField.getDefaultAppearance();
  field.acroField.setDefaultAppearance(withFontSize(fieldDa, size));
  for (const w of field.acroField.getWidgets()) w.setDefaultAppearance(withFontSize(w.getDefaultAppearance() ?? fieldDa, size));
}

// Redrawing an appearance makes pdf-lib rewrite /DA to our subset font at a fixed size. A field that
// stays live must keep its own /DA, so the next app that edits it uses the form's font and sizing.
function refreshKeepingDa(field: PDFField, font: PDFFont): void {
  const DA = PDFName.of('DA');
  const dicts = [field.acroField.dict, ...field.acroField.getWidgets().map((w) => w.dict)];
  const saved = dicts.map((d) => d.get(DA));
  if (field instanceof PDFCheckBox) {
    // Unchecking only flips /AS to Off; existing on/off appearances already cover that.
    if (field.needsAppearancesUpdate()) field.defaultUpdateAppearances();
  } else if (field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList) {
    field.defaultUpdateAppearances(font);
  }
  dicts.forEach((d, i) => {
    const v = saved[i];
    if (v === undefined) d.delete(DA);
    else d.set(DA, v);
  });
}

// `sizes` holds the text size (pt) each field's input showed; see FormField.fontSize.
export function applyFields(pdf: PDFDocument, values: Record<string, FieldValue>, font: PDFFont, fontBytes: Uint8Array, sizes: Record<string, number> = {}): void {
  // pdf.getForm() is not read-only: it deletes XFA data and adds an empty AcroForm to a PDF without
  // one. Plan on a side-effect-free view first, and only take the real form when something is written.
  const acroForm = pdf.catalog.getAcroForm();
  if (!acroForm || Object.keys(values).length === 0) return;
  const peek = PDFForm.of(acroForm, pdf);
  if (!peek.getFields().some((f) => planWrite(f, values[f.getName()], fontBytes))) return;

  const form = pdf.getForm();
  const writes = form.getFields().map((f) => planWrite(f, values[f.getName()], fontBytes)).filter((w): w is Write => w !== null);
  for (const w of writes) w.apply();
  for (const w of writes) {
    if (w.kind === 'clear') refreshKeepingDa(w.field, font);
    else {
      const size = sizes[w.field.getName()];
      if (size > 0 && (w.field instanceof PDFTextField || w.field instanceof PDFDropdown || w.field instanceof PDFOptionList)) forceFontSize(w.field, size);
      // Noto Sans so accented names render in the appearance, not the form's default Helvetica.
      w.field.defaultUpdateAppearances(font);
    }
  }
  for (const w of writes) if (w.kind === 'fill') flattenField(form, w.field);
}
