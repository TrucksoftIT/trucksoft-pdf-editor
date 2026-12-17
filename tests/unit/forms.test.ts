import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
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
