import { describe, it, expect } from 'vitest';
import { cleanupSignature } from '../../src/signatures/cleanup';

type Img = { width: number; height: number; data: Uint8ClampedArray };

function paper(w: number, h: number, lum: number): Img {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([lum, lum, lum, 255], i * 4);
  return { width: w, height: h, data };
}
function fillRect(img: Img, x0: number, y0: number, w: number, h: number, rgba: number[]) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) img.data.set(rgba, (y * img.width + x) * 4);
}
const alphaAt = (img: Img, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3];

describe('cleanupSignature', () => {
  it('makes paper transparent and crops to ink + 8px', () => {
    const img = paper(200, 100, 200);
    fillRect(img, 60, 40, 50, 10, [10, 10, 10, 255]);
    const out = cleanupSignature(img, 0.5);
    expect(out.width).toBe(50 + 16);
    expect(out.height).toBe(10 + 16);
    expect(alphaAt(out, 0, 0)).toBe(0);
    expect(alphaAt(out, 8 + 25, 8 + 5)).toBe(255);
  });

  it('only crops an already-transparent image, keeping colours', () => {
    const img = paper(200, 100, 200);
    for (let i = 0; i < 200 * 100; i++) img.data[i * 4 + 3] = 0;
    fillRect(img, 60, 40, 50, 10, [200, 30, 30, 255]);
    const out = cleanupSignature(img, 0.5);
    expect(out.width).toBe(66);
    expect(out.height).toBe(26);
    const i = ((8 + 5) * out.width + 8 + 25) * 4;
    expect([...out.data.slice(i, i + 4)]).toEqual([200, 30, 30, 255]);
  });

  it('leaves a blank page as a tiny transparent image rather than throwing', () => {
    const out = cleanupSignature(paper(20, 20, 220), 0.5);
    expect(out.width).toBeGreaterThan(0);
    expect(alphaAt(out, 0, 0)).toBe(0);
  });
});
