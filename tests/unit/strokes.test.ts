import { expect, test } from 'vitest';
import { strokeOutlinePath } from '../../src/draw/strokes';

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
