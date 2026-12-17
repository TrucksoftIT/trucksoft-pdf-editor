import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { openPdf } from '../../src/pdf/open';
import { pdfToView, viewToPdf } from '../../src/pdf/coords';
import { exportPdf } from '../../src/pdf/export';
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PEN_RGB, type Item, type PageGeom } from '../../src/model/types';

const read = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/${n}`));
const fontBytes = new Uint8Array(readFileSync('public/fonts/NotoSans-Regular.ttf'));
// 2x2 RGBA PNG with a transparent pixel.
const PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP4z8Dwn4GBgYEBRAAAKvQD/Z+qC/MAAAAASUVORK5CYII=', 'base64'));

async function open(name: string) {
  const r = await openPdf(read(name));
  if (!r.ok) throw new Error('fixture failed to open');
  return r;
}
const text = (id: string, page: number, x: number, baselineY: number, t: string): Item =>
  ({ id, page, kind: 'text', x, baselineY, fontSize: 12, color: 'black', text: t });

async function textOrigins(bytes: Uint8Array, pageIdx: number) {
  const r = await openPdf(bytes);
  if (!r.ok) throw new Error('reopen failed');
  const content = await (await r.doc.getPage(pageIdx + 1)).getTextContent();
  return content.items.map((i: any) => ({ s: i.str as string, e: i.transform[4] as number, f: i.transform[5] as number }));
}

describe('exportPdf', () => {
  test('text lands next to the label', async () => {
    const r = await open('label.pdf');
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes,
      items: [text('a', 0, 120, 142, 'Adébáyọ Ọlá')] });
    const found = (await textOrigins(out, 0)).find((t) => t.s.includes('Adébáyọ'))!;
    expect(found).toBeTruthy();
    const o = viewToPdf({ x: 120, y: 142 }, r.pages[0]);
    expect(found.e).toBeCloseTo(o.x, 0);
    expect(found.f).toBeCloseTo(o.y, 0);
  });

  test('items land correctly on every page of mixed.pdf', async () => {
    const r = await open('mixed.pdf');
    expect(r.pages).toHaveLength(5);
    const items = r.pages.map((_, n) => text(`t${n}`, n, 100, 100, `P${n}`));
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes, items });
    for (let n = 0; n < 5; n++) {
      const o = viewToPdf({ x: 100, y: 100 }, r.pages[n]);
      const found = (await textOrigins(out, n)).find((t) => t.s === `P${n}`);
      expect(found, `page ${n}`).toBeTruthy();
      // pdf.js text transform is in PDF user space; for rotated pages the glyph origin is the same point.
      expect(found!.e).toBeCloseTo(o.x, 0);
      expect(found!.f).toBeCloseTo(o.y, 0);
    }
    expect((await PDFDocument.load(out)).getPageCount()).toBe(5);
  });

  test('text on a rotated page reads in view direction', async () => {
    const r = await open('mixed.pdf');
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes,
      items: [text('a', 3, 100, 100, 'Hello')] });
    const rr = await openPdf(out);
    if (!rr.ok) throw new Error();
    const t = (await (await rr.doc.getPage(4)).getTextContent()).items.find((i: any) => i.str === 'Hello') as any;
    // Text matrix a,b is the baseline direction in PDF space; for /Rotate 90 view +x is PDF +y.
    expect(t.transform[0]).toBeCloseTo(0, 3);
    expect(t.transform[1]).toBeGreaterThan(0);
  });

  test('exporting twice from the same input gives identical page content', async () => {
    const r = await open('mixed.pdf');
    const input = { bytes: r.bytes, pages: r.pages, fields: {}, fontBytes, items: [text('a', 0, 100, 100, 'Twice')] };
    const a = await exportPdf(input);
    const b = await exportPdf(input);
    const ta = await textOrigins(a, 0);
    const tb = await textOrigins(b, 0);
    expect(tb).toEqual(ta);
    expect(ta.some((t) => t.s === 'Twice')).toBe(true);
    expect(Math.abs(a.length - b.length)).toBeLessThan(64);
  });

  test('original bytes are unchanged after export', async () => {
    const r = await open('label.pdf');
    const copy = r.bytes.slice();
    await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes, items: [text('a', 0, 100, 100, 'x')] });
    expect(Buffer.from(r.bytes).equals(Buffer.from(copy))).toBe(true);
  });

  test('unsupported characters are stripped rather than crashing', async () => {
    const r = await open('label.pdf');
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes,
      items: [text('a', 0, 100, 100, 'ok 😀 fine\nsecond')] });
    const strs = (await textOrigins(out, 0)).map((t) => t.s).join('|');
    expect(strs).toContain('ok');
    expect(strs).toContain('second');
  });

  test('shapes, ink, strokes and a PNG image export, with marker opacity and Multiply', async () => {
    const r = await open('label.pdf');
    const rect = { x: 100, y: 200, w: 60, h: 30 };
    const pts = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 100 + i * 10, y: 300 + i, pressure: 0.5 }));
    const items: Item[] = [
      { id: '1', page: 0, kind: 'tick', rect, color: 'green' },
      { id: '2', page: 0, kind: 'cross', rect, color: 'red' },
      { id: '3', page: 0, kind: 'rect', rect, color: 'blue' },
      { id: '4', page: 0, kind: 'line', from: { x: 10, y: 10 }, to: { x: 90, y: 40 }, color: 'black' },
      { id: '5', page: 0, kind: 'ink', rect, color: 'darkBlue', isSignature: true, ink: { paths: ['M0 0 L50 20 L0 40 Z'], box: { w: 50, h: 40 } } },
      { id: '6', page: 0, kind: 'stroke', tool: 'pen', points: pts, width: 3, color: 'blue' },
      { id: '7', page: 0, kind: 'stroke', tool: 'marker', points: pts, width: 14, color: 'yellow' },
      { id: '8', page: 0, kind: 'image', rect: { x: 200, y: 200, w: 40, h: 40 }, mime: 'image/png', bytes: PNG, isSignature: false },
    ];
    const base = await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes, items: [] });
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes, items });
    expect(out.length).toBeGreaterThan(base.length);

    const doc = await PDFDocument.load(out);
    const res = doc.getPage(0).node.Resources()!;
    const xo = res.lookup(PDFName.of('XObject'), PDFDict);
    expect(xo.keys().length).toBeGreaterThan(0);
    const gs = res.lookup(PDFName.of('ExtGState'), PDFDict);
    const states = gs.keys().map((k) => gs.lookup(k, PDFDict));
    const marker = states.find((s) => s.get(PDFName.of('BM'))?.toString() === '/Multiply')!;
    expect(marker).toBeTruthy();
    const ca = marker.lookup(PDFName.of('ca'), PDFNumber).asNumber();
    expect(ca).toBeCloseTo(0.35, 5);
  });

  // Reads drawn path geometry back through pdf.js and maps it to view space, so a rotated page
  // proves the anchor/rotate maths (not just text) puts shapes where the editor showed them.
  test('strokes, ticks and ink on the /Rotate 90 page land at their view position', async () => {
    const r = await open('mixed.pdf');
    const g: PageGeom = r.pages[3];
    expect(g.rotation).toBe(90);
    const tick: Item = { id: 't', page: 3, kind: 'tick', rect: { x: 100, y: 200, w: 40, h: 20 }, color: 'green' };
    const stroke: Item = { id: 's', page: 3, kind: 'stroke', tool: 'pen', width: 4, color: 'red',
      points: [{ x: 300, y: 150, pressure: 0.5 }, { x: 340, y: 150, pressure: 0.5 }] };
    const ink: Item = { id: 'i', page: 3, kind: 'ink', rect: { x: 50, y: 60, w: 100, h: 50 }, color: 'black', isSignature: true,
      ink: { paths: ['M0 0 L100 0 L100 50 L0 50 Z'], box: { w: 100, h: 50 } } };
    const out = await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes, items: [tick, stroke, ink] });
    const rr = await openPdf(out);
    if (!rr.ok) throw new Error();
    const ol = await (await rr.doc.getPage(4)).getOperatorList();

    // Walk the operator list tracking the CTM; collect every path vertex in PDF space.
    type M = number[];
    const mul = (a: M, b: M): M => [
      a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
      a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    let ctm: M = [1, 0, 0, 1, 0, 0];
    const stack: M[] = [];
    const paths: { x: number; y: number }[][] = [];
    ol.fnArray.forEach((fn: number, i: number) => {
      const a = ol.argsArray[i] as any;
      if (fn === OPS.save) stack.push(ctm);
      else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
      else if (fn === OPS.transform) ctm = mul(ctm, a as M);
      else if (fn === OPS.constructPath) {
        const ops: number[] = a[0]; const c: number[] = a[1];
        const verts: { x: number; y: number }[] = []; let k = 0;
        for (const op of ops) {
          if (op === OPS.moveTo || op === OPS.lineTo) { verts.push({ x: c[k], y: c[k + 1] }); k += 2; }
          else if (op === OPS.curveTo) { verts.push({ x: c[k + 4], y: c[k + 5] }); k += 6; }
          else if (op === OPS.curveTo2 || op === OPS.curveTo3) { verts.push({ x: c[k + 2], y: c[k + 3] }); k += 4; }
          else if (op === OPS.rectangle) { verts.push({ x: c[k], y: c[k + 1] }); k += 4; }
        }
        paths.push(verts.map((v) => ({ x: ctm[0] * v.x + ctm[2] * v.y + ctm[4], y: ctm[1] * v.x + ctm[3] * v.y + ctm[5] })));
      }
    });
    const near = (p: { x: number; y: number }, vx: number, vy: number) => {
      const v = pdfToView(p, g);
      return Math.abs(v.x - vx) < 0.6 && Math.abs(v.y - vy) < 0.6;
    };
    const has = (vx: number, vy: number) => paths.some((vs) => vs.some((p) => near(p, vx, vy)));
    // tick start (0.15w, 0.55h) and end (0.85w, 0.15h) in rect-local view coordinates
    expect(has(100 + 6, 200 + 11)).toBe(true);
    expect(has(100 + 34, 200 + 3)).toBe(true);
    // ink square corners
    expect(has(50, 60)).toBe(true);
    expect(has(150, 110)).toBe(true);
    // stroke outline stays near its y=150 line, x between 296 and 344 in view space
    const sv = paths.flat().map((p) => pdfToView(p, g)).filter((v) => v.x > 290 && v.x < 350 && v.y > 140 && v.y < 160);
    expect(sv.length).toBeGreaterThan(3);
  });

  // A filled box is one path painted with fill-then-stroke (fill under the outline, as on screen);
  // an unfilled one is only stroked. Colours are read back from the operator list.
  test('a filled box is filled with its fill colour under an outline in its own colour', async () => {
    const r = await open('label.pdf');
    const ops = async (items: Item[]) => {
      const out = await exportPdf({ bytes: r.bytes, pages: r.pages, fields: {}, fontBytes, items });
      const rr = await openPdf(out);
      if (!rr.ok) throw new Error('reopen failed');
      const ol = await (await rr.doc.getPage(1)).getOperatorList();
      return ol.fnArray.map((fn: number, i: number) => ({ fn, args: ol.argsArray[i] }));
    };
    const rgb255 = (c: [number, number, number]) => c.map((v) => Math.round(v * 255));
    const rect = { x: 100, y: 200, w: 60, h: 30 };

    const filled = await ops([{ id: 'b', page: 0, kind: 'rect', rect, color: 'blue', fill: 'red' }]);
    const paint = filled.findIndex((o) => o.fn === OPS.fillStroke || o.fn === OPS.closeFillStroke);
    expect(paint).toBeGreaterThan(-1);
    const before = filled.slice(0, paint);
    const fill = before.filter((o) => o.fn === OPS.setFillRGBColor).at(-1)!;
    const stroke = before.filter((o) => o.fn === OPS.setStrokeRGBColor).at(-1)!;
    expect(Array.from(Object.values(fill.args))).toEqual(rgb255(PEN_RGB.red));
    expect(Array.from(Object.values(stroke.args))).toEqual(rgb255(PEN_RGB.blue));

    // White is written as 1 1 1, for the fill and for the outline.
    const white = await ops([{ id: 'b', page: 0, kind: 'rect', rect, color: 'white', fill: 'white' }]);
    const wp = white.findIndex((o) => o.fn === OPS.fillStroke || o.fn === OPS.closeFillStroke);
    expect(wp).toBeGreaterThan(-1);
    expect(Array.from(Object.values(white.slice(0, wp).filter((o) => o.fn === OPS.setFillRGBColor).at(-1)!.args))).toEqual([255, 255, 255]);
    expect(Array.from(Object.values(white.slice(0, wp).filter((o) => o.fn === OPS.setStrokeRGBColor).at(-1)!.args))).toEqual([255, 255, 255]);

    // No outline: the fill is painted with no stroke operator at all.
    const noLine = await ops([{ id: 'b', page: 0, kind: 'rect', rect, color: null, fill: 'green' }]);
    expect(noLine.some((o) => o.fn === OPS.fill || o.fn === OPS.eoFill)).toBe(true);
    expect(noLine.some((o) => o.fn === OPS.stroke || o.fn === OPS.closeStroke || o.fn === OPS.fillStroke || o.fn === OPS.closeFillStroke || o.fn === OPS.eoFillStroke || o.fn === OPS.closeEOFillStroke)).toBe(false);
    expect(Array.from(Object.values(noLine.filter((o) => o.fn === OPS.setFillRGBColor).at(-1)!.args))).toEqual(rgb255(PEN_RGB.green));

    for (const fill of [undefined, null]) {
      const plain = await ops([{ id: 'b', page: 0, kind: 'rect', rect, color: 'blue', fill }]);
      expect(plain.some((o) => o.fn === OPS.fillStroke || o.fn === OPS.closeFillStroke || o.fn === OPS.fill || o.fn === OPS.eoFill)).toBe(false);
      expect(plain.some((o) => o.fn === OPS.stroke || o.fn === OPS.closeStroke)).toBe(true);
    }
  });
});
