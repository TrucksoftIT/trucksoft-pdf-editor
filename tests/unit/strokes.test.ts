import { describe, expect, test } from 'vitest';
import { markersFirst, strokeHit, strokeOutlinePath, strokesHitByPath } from '../../src/draw/strokes';
import type { Item } from '../../src/model/types';

function bbox(d: string) {
  const n = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

test('a tap makes a dot, not an empty path', () => {
  expect(strokeOutlinePath([{ x: 10, y: 10, pressure: 0.5 }], 4, 'pen')).not.toBe('');
  expect(strokeOutlinePath([{ x: 10, y: 10, pressure: 0.5 }], 14, 'marker')).not.toBe('');
});
test('no points gives an empty path', () => {
  expect(strokeOutlinePath([], 4, 'pen')).toBe('');
});
test('marker line keeps a constant thickness equal to its width', () => {
  const pts = Array.from({ length: 21 }, (_, i) => ({ x: 20 + i * 5, y: 50, pressure: 0.5 }));
  expect(bbox(strokeOutlinePath(pts, 14, 'marker')).h).toBeCloseTo(14, 0);
});

const line: Extract<Item, { kind: 'stroke' }> = {
  id: 's1', page: 0, kind: 'stroke', tool: 'pen', width: 2, color: 'blue',
  points: [{ x: 0, y: 0, pressure: 0.5 }, { x: 100, y: 0, pressure: 0.5 }],
};

describe('strokeHit', () => {
  test('hits within half the width plus the radius, not beyond', () => {
    expect(strokeHit(line, { x: 50, y: 6 }, 6)).toBe(true); // 6 <= 1 + 6
    expect(strokeHit(line, { x: 50, y: 8 }, 6)).toBe(false);
  });
  test('is limited to the segment ends', () => {
    expect(strokeHit(line, { x: 110, y: 0 }, 6)).toBe(false);
    expect(strokeHit(line, { x: 105, y: 0 }, 6)).toBe(true);
  });
  test('a single-point stroke (a dot) is hit around that point', () => {
    const dot = { ...line, points: [{ x: 10, y: 10, pressure: 0.5 }] };
    expect(strokeHit(dot, { x: 14, y: 10 }, 6)).toBe(true);
    expect(strokeHit(dot, { x: 30, y: 10 }, 6)).toBe(false);
  });
});

describe('strokesHitByPath', () => {
  const other: Item = { ...line, id: 's2', page: 1 };
  const text: Item = { id: 't', page: 0, kind: 'text', x: 40, baselineY: 0, fontSize: 12, color: 'black', text: 'hi' };
  test('a drag crossing the line between samples still hits', () => {
    expect(strokesHitByPath([line, other, text], 0, [{ x: 50, y: -20 }, { x: 50, y: 20 }], 6)).toEqual(['s1']);
  });
  test('only pen and marker strokes on that page are erasable', () => {
    expect(strokesHitByPath([other, text], 0, [{ x: 50, y: -20 }, { x: 50, y: 20 }], 6)).toEqual([]);
  });
  test('a path that stays clear hits nothing', () => {
    expect(strokesHitByPath([line], 0, [{ x: 0, y: 30 }, { x: 100, y: 30 }], 6)).toEqual([]);
  });
  test('a one-point path (a tap) hits what it touches', () => {
    expect(strokesHitByPath([line], 0, [{ x: 50, y: 5 }], 6)).toEqual(['s1']);
  });
  test('a crossing between two distant samples is found even when no sample is near', () => {
    expect(strokesHitByPath([line], 0, [{ x: 30, y: 200 }, { x: 70, y: -200 }], 6)).toEqual(['s1']);
  });
});

test('markersFirst puts markers beneath everything else, keeping each group in order', () => {
  const m = { ...line, id: 'm', tool: 'marker', color: 'yellow', width: 14 } as Item;
  const t: Item = { id: 't', page: 0, kind: 'text', x: 0, baselineY: 0, fontSize: 12, color: 'black', text: 'a' };
  expect(markersFirst([line, m, t]).map((i) => i.id)).toEqual(['m', 's1', 't']);
});
