import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { openPdf } from '../../src/pdf/open';
import { pdfToView } from '../../src/pdf/coords';
import { findSnapTarget, getTextLines } from '../../src/pdf/textLines';

const read = (n: string) => new Uint8Array(readFileSync(`tests/fixtures/${n}`));

async function open(name: string) {
  const r = await openPdf(read(name));
  if (!r.ok) throw new Error('fixture failed to open');
  return r;
}

describe('text lines and snap-to-label', () => {
  test('finds the label line and snaps next to it', async () => {
    const r = await open('label.pdf');
    const lines = await getTextLines(await r.doc.getPage(1));
    const full = lines.find((l) => Math.abs(l.baselineY - 142) < 0.5)!;
    expect(full.x0).toBeCloseTo(72, 0);
    expect(full.fontSize).toBeCloseTo(12, 0);
    expect(findSnapTarget(lines, { x: full.x1 + 20, y: 138 })).toEqual({ baselineY: full.baselineY, fontSize: full.fontSize });
    expect(findSnapTarget(lines, { x: full.x1 + 20, y: 400 })).toBeNull();
    expect(findSnapTarget(lines, { x: full.x1 + 300, y: 140 })).toBeNull();
    expect(findSnapTarget([{ x0: 0, x1: 50, baselineY: 100, fontSize: 40 }], { x: 60, y: 90 })!.fontSize).toBe(24);
  });

  test('a /Rotate 90 page yields horizontal lines in view space', async () => {
    const r = await open('mixed.pdf');
    const lines = await getTextLines(await r.doc.getPage(4));
    expect(lines.length).toBeGreaterThan(0);
    const line = lines[0];
    expect(line.x1).toBeGreaterThan(line.x0);
    // "Page 4" is drawn with its origin at PDF (72, 842 - 100).
    const origin = pdfToView({ x: 72, y: 742 }, r.pages[3]);
    expect(line.baselineY).toBeCloseTo(origin.y, 0);
    expect(line.x0).toBeCloseTo(origin.x, 0);
  });
});
