import { describe, expect, test } from 'vitest';
import { anchorAt, contentY } from '../../src/ui/zoomAnchor';

const PAD = 12;
const GAP = 12;
// Fit-width page heights in px (zoom factor 1); 30 pages like a long delivery-note bundle.
const heights = Array.from({ length: 30 }, (_, i) => (i % 3 === 2 ? 300 : 560));

// Where page i starts in the scroll content at a given factor: the top padding and the gaps
// between pages do not scale, the pages do.
const pageTop = (i: number, f: number) => PAD + GAP * i + f * heights.slice(0, i).reduce((a, b) => a + b, 0);

describe('zoom anchor', () => {
  test('a point keeps its place on its own page when the zoom changes, however far down', () => {
    for (const page of [0, 1, 12, 29]) {
      const y = pageTop(page, 1) + 100;
      const a = anchorAt(y, heights, 1, PAD, GAP);
      expect(a.page).toBe(page);
      // 100 px into the page at factor 1 is 300 px into it at factor 3.
      expect(contentY(a, heights, 3, PAD, GAP)).toBeCloseTo(pageTop(page, 3) + 300, 6);
    }
  });

  test('round trip at the same factor is exact, including the gaps and the top padding', () => {
    for (const y of [0, 5, PAD, pageTop(3, 2) - 6, pageTop(20, 2) + 1, pageTop(29, 2) + 2000]) {
      expect(contentY(anchorAt(y, heights, 2, PAD, GAP), heights, 2, PAD, GAP)).toBeCloseTo(y, 6);
    }
  });
});
