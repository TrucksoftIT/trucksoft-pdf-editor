import { describe, it, expect } from 'vitest';
import { strokesToInk } from '../../src/signatures/ink';

const p = (x: number, y: number) => ({ x, y, pressure: 0.5 });
// perfect-freehand's streamlining lags behind sparse input, so sample densely like a real pointer.
const line = (x0: number, y0: number, x1: number, y1: number) =>
  Array.from({ length: 41 }, (_, i) => p(x0 + ((x1 - x0) * i) / 40, y0 + ((y1 - y0) * i) / 40));

describe('strokesToInk', () => {
  const ink = strokesToInk([
    line(100, 100, 160, 120),
    line(110, 140, 150, 140),
  ]);

  it('keeps one path per stroke', () => {
    expect(ink.paths).toHaveLength(2);
  });

  it('translates so every coordinate sits inside the box', () => {
    for (const d of ink.paths) {
      const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
      // path numbers alternate x, y
      nums.forEach((n, i) => {
        const max = i % 2 === 0 ? ink.box.w : ink.box.h;
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(max);
      });
    }
  });

  it('sizes the box to the ink plus stroke width and margins', () => {
    // 60 wide + about one stroke width + 2x4 margin
    expect(ink.box.w).toBeGreaterThan(60 + 8);
    expect(ink.box.w).toBeLessThan(60 + 3 + 8 + 2);
  });

  it('handles no strokes', () => {
    expect(strokesToInk([])).toEqual({ paths: [], box: { w: 8, h: 8 } });
  });
});
