import { PDFCheckBox, PDFDropdown, PDFField, PDFFont, PDFForm, PDFOptionList, PDFPage, PDFRef, PDFTextField, PDFWidgetAnnotation, popGraphicsState, pushGraphicsState, drawObject, translate, rotateInPlace } from 'pdf-lib';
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
};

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
      out.push({
        name: a.fieldName,
        type,
        page: i,
        rect: { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) },
        ...(type === 'dropdown' ? { options: (a.options ?? []).map((o) => o.displayValue ?? o.exportValue) } : {}),
        value,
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

export function applyFields(pdf: PDFDocument, values: Record<string, FieldValue>, font: PDFFont, fontBytes: Uint8Array): void {
  const form = pdf.getForm();
  const filled: PDFField[] = [];
  for (const field of form.getFields()) {
    const v = values[field.getName()];
    if (!isFilled(v)) continue; // unfilled stays live; unknown names in `values` are never visited
    if (field instanceof PDFTextField && typeof v === 'string') field.setText(stripUnsupportedChars(v, fontBytes)); // the warning promises these are left out; drawing them would throw or show boxes
    else if (field instanceof PDFCheckBox && v === true) field.check();
    else if ((field instanceof PDFDropdown || field instanceof PDFOptionList) && typeof v === 'string') {
      // A stale value that is not one of the options would throw; leave such a field live.
      if (!field.getOptions().includes(v)) continue;
      field.select(v);
    } else continue; // radios, signatures, type/value mismatches are not filled here
    filled.push(field);
  }
  if (!filled.length) return;
  // Noto Sans so accented names render in the appearance, not the form's default Helvetica.
  for (const field of filled) field.defaultUpdateAppearances(font);
  for (const field of filled) flattenField(form, field);
}
