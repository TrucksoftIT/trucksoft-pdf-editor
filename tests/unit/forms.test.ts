import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFName, type PDFForm, type PDFPage } from 'pdf-lib';
import type { Item } from '../../src/model/types';
import { openPdf } from '../../src/pdf/open';
import { exportPdf } from '../../src/pdf/export';
import { getFormFields } from '../../src/pdf/forms';

const read = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/${n}`));
const fontBytes = new Uint8Array(readFileSync('public/fonts/NotoSans-Regular.ttf'));

async function open(name: string) {
  const r = await openPdf(read(name));
  if (!r.ok) throw new Error('fixture failed to open');
  return r;
}

describe('forms', () => {
  test('getFormFields lists every widget with type, options and a view rect', async () => {
    const r = await open('form.pdf');
    const fields = await getFormFields(r.doc, r.pages);
    expect(fields.map((f) => f.name).sort()).toEqual(['agree', 'depot', 'fullName', 'managerSig', 'witness']);
    expect(fields.find((f) => f.name === 'depot')!.options).toEqual(['Lagos', 'Port Harcourt', 'Kano']);
    const types = Object.fromEntries(fields.map((f) => [f.name, f.type]));
    expect(types).toEqual({ fullName: 'text', agree: 'checkbox', depot: 'dropdown', managerSig: 'signature', witness: 'text' });
    const full = fields.find((f) => f.name === 'fullName')!;
    expect(full.page).toBe(0);
    expect(full.rect.w).toBeGreaterThan(0);
    expect(full.rect.h).toBeGreaterThan(0);
    expect(full.value).toBe('');
    expect(fields.find((f) => f.name === 'agree')!.value).toBe(false);
  });

  test('unsupported characters in a text field are left out instead of failing the export', async () => {
    const r = await open('form.pdf');
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, items: [], fontBytes, fields: { fullName: 'Ada 😀 Obi' } });
    const again = await openPdf(out);
    if (!again.ok) throw new Error('reopen failed');
    const all = (await (await again.doc.getPage(1)).getTextContent()).items.map((i: any) => i.str).join(' ');
    expect(all).toContain('Ada');
    expect(all).toContain('Obi');
    expect(all).not.toContain('😀');
  });

  test('export flattens only the filled fields and leaves the rest live', async () => {
    const r = await open('form.pdf');
    const out = await exportPdf({
      bytes: r.bytes, pages: r.pages, items: [], fontBytes,
      fields: { fullName: 'Ọlá Ade', agree: true, depot: 'Kano', witness: '', stale: 'x' },
    });
    const reloaded = await PDFDocument.load(out);
    expect(reloaded.getForm().getFields().map((f) => f.getName()).sort()).toEqual(['managerSig', 'witness']);
    const again = await openPdf(out);
    if (!again.ok) throw new Error('reopen failed');
    const content = await (await again.doc.getPage(1)).getTextContent();
    const all = content.items.map((i: any) => i.str).join(' ');
    expect(all).toContain('Ọlá Ade');
    expect(all).toContain('Kano');
  });
});

// Builds a small form in-test so each case controls exactly what the PDF holds.
async function buildForm(make: (doc: PDFDocument, page: PDFPage, form: PDFForm) => void, saveOptions = {}) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  make(doc, page, doc.getForm());
  return doc.save(saveOptions);
}

async function openBytes(bytes: Uint8Array) {
  const r = await openPdf(bytes);
  if (!r.ok) throw new Error('failed to open');
  return r;
}

async function pageText(bytes: Uint8Array) {
  const r = await openBytes(bytes);
  return (await (await r.doc.getPage(1)).getTextContent()).items as { str: string; transform: number[] }[];
}

describe('forms: values the user cleared', () => {
  test('clearing pre-filled text, unchecking a pre-checked box and blanking a dropdown are saved, and the fields stay live', async () => {
    const bytes = await buildForm((_d, page, form) => {
      const t = form.createTextField('pre');
      t.addToPage(page, { x: 100, y: 700, width: 200, height: 22 });
      t.setText('Old value');
      const c = form.createCheckBox('chk');
      c.addToPage(page, { x: 100, y: 650, width: 18, height: 18 });
      c.check();
      const d = form.createDropdown('dd');
      d.addOptions(['A', 'B']);
      d.addToPage(page, { x: 100, y: 600, width: 200, height: 22 });
      d.select('B');
    });
    const r = await openBytes(bytes);
    const before = await getFormFields(r.doc, r.pages);
    expect(Object.fromEntries(before.map((f) => [f.name, f.value]))).toEqual({ pre: 'Old value', chk: true, dd: 'B' });
    const daBefore = (await PDFDocument.load(bytes)).getForm().getTextField('pre').acroField.getDefaultAppearance();

    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, items: [], fontBytes, fields: { pre: '', chk: false, dd: '' } });
    const form = (await PDFDocument.load(out)).getForm();
    expect(form.getFields().map((f) => f.getName()).sort()).toEqual(['chk', 'dd', 'pre']);
    expect(form.getTextField('pre').getText() ?? '').toBe('');
    expect(form.getCheckBox('chk').isChecked()).toBe(false);
    expect(form.getDropdown('dd').getSelected()).toEqual([]);
    // Still live with its own /DA, so the next app to edit it uses the form's font and size.
    expect(form.getTextField('pre').acroField.getDefaultAppearance()).toBe(daBefore);
    // The old text must not still show through a stale appearance.
    expect((await pageText(out)).map((i) => i.str).join(' ')).not.toContain('Old value');
  });

  test('a value the PDF already had empty is not written', async () => {
    const r = await open('form.pdf');
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, items: [], fontBytes, fields: { witness: '', agree: false } });
    const form = (await PDFDocument.load(out)).getForm();
    expect(form.getFields().map((f) => f.getName()).sort()).toEqual(['agree', 'depot', 'fullName', 'managerSig', 'witness']);
  });
});

describe('forms: /MaxLen', () => {
  test('getFormFields reports the limit and an over-long value is cut to it instead of failing the save', async () => {
    const bytes = await buildForm((_d, page, form) => {
      const t = form.createTextField('code');
      t.setMaxLength(5);
      t.addToPage(page, { x: 100, y: 700, width: 200, height: 22 });
    });
    const r = await openBytes(bytes);
    const fields = await getFormFields(r.doc, r.pages);
    expect(fields.find((f) => f.name === 'code')!.maxLen).toBe(5);
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, items: [], fontBytes, fields: { code: 'ABCDEFGH' } });
    const all = (await pageText(out)).map((i) => i.str).join(' ');
    expect(all).toContain('ABCDE');
    expect(all).not.toContain('ABCDEF');
  });
});

describe('forms: saving leaves untouched fields alone', () => {
  test('an untouched field holding "ọ" with no appearance does not break a save that only adds a tick', async () => {
    const bytes = await buildForm((_d, page, form) => {
      const t = form.createTextField('note');
      t.addToPage(page, { x: 100, y: 700, width: 200, height: 22 });
      t.setText('ọ');
      // No appearance stream: a viewer must build one, and pdf-lib would do it with Helvetica.
      t.acroField.getWidgets()[0].dict.delete(PDFName.of('AP'));
    }, { updateFieldAppearances: false });
    const r = await openBytes(bytes);
    const tick: Item = { id: 't', page: 0, kind: 'tick', rect: { x: 50, y: 50, w: 16, h: 16 }, color: 'black' };
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, items: [tick], fontBytes, fields: {} });
    const field = (await PDFDocument.load(out)).getForm().getTextField('note');
    expect(field.getText()).toBe('ọ');
    expect(field.acroField.getWidgets()[0].dict.get(PDFName.of('AP'))).toBeUndefined();
  });

  test('filling one field leaves an untouched "ọ" field without an appearance as it was', async () => {
    const bytes = await buildForm((_d, page, form) => {
      const t = form.createTextField('note');
      t.addToPage(page, { x: 100, y: 700, width: 200, height: 22 });
      t.setText('ọ');
      t.acroField.getWidgets()[0].dict.delete(PDFName.of('AP'));
      form.createTextField('other').addToPage(page, { x: 100, y: 600, width: 200, height: 22 });
    }, { updateFieldAppearances: false });
    const r = await openBytes(bytes);
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, items: [], fontBytes, fields: { other: 'Ada' } });
    const form = (await PDFDocument.load(out)).getForm();
    expect(form.getFields().map((f) => f.getName())).toEqual(['note']);
    expect(form.getTextField('note').getText()).toBe('ọ');
    expect(form.getTextField('note').acroField.getWidgets()[0].dict.get(PDFName.of('AP'))).toBeUndefined();
  });

  test('a PDF with no form gets no AcroForm added', async () => {
    const r = await open('label.pdf');
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, items: [], fontBytes, fields: { stale: 'x' } });
    expect((await PDFDocument.load(out)).catalog.get(PDFName.of('AcroForm'))).toBeUndefined();
  });
});

describe('forms: text size', () => {
  const sizeOf = (t: number[]) => Math.hypot(t[0], t[1]);

  test('a field with an automatic size is saved at the size getFormFields gives the input', async () => {
    const r = await open('form.pdf');
    const fields = await getFormFields(r.doc, r.pages);
    const full = fields.find((f) => f.name === 'fullName')!;
    expect(full.fontSize).toBeGreaterThan(4);
    const out = await exportPdf({
      bytes: r.bytes, pages: r.pages, items: [], fontBytes,
      fields: { fullName: 'Ada Obi' }, fieldSizes: { fullName: full.fontSize },
    });
    const item = (await pageText(out)).find((i) => i.str.includes('Ada'))!;
    expect(Math.abs(sizeOf(item.transform) - full.fontSize)).toBeLessThanOrEqual(0.5);
  });

  test('a field with a fixed /DA size shows and saves at that size', async () => {
    const bytes = await buildForm((_d, page, form) => {
      const t = form.createTextField('fixed');
      t.addToPage(page, { x: 100, y: 700, width: 300, height: 30 });
      t.setFontSize(9);
    });
    const r = await openBytes(bytes);
    const f = (await getFormFields(r.doc, r.pages)).find((x) => x.name === 'fixed')!;
    expect(f.fontSize).toBe(9);
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, items: [], fontBytes, fields: { fixed: 'Kano depot' }, fieldSizes: { fixed: f.fontSize } });
    const item = (await pageText(out)).find((i) => i.str.includes('Kano'))!;
    expect(Math.abs(sizeOf(item.transform) - 9)).toBeLessThanOrEqual(0.5);
  });
});
