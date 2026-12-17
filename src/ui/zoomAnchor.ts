// Vertical scroll anchoring for zoom. Pages scale with the zoom factor but the top padding and the
// gaps between pages do not, so "scroll position / factor" drifts by gap x pageIndex x (f'/f - 1) px
// deep in a long document. A content point is therefore kept as (page, offset into that page in
// fit-width px), which maps back exactly at any factor.

export type Anchor = { page: number; local: number };

// heights: each page's height at fit width (factor 1), in px.
export function anchorAt(y: number, heights: number[], factor: number, pad: number, gap: number): Anchor {
  let top = pad;
  let page = 0;
  for (let i = 1; i < heights.length; i++) {
    const next = top + heights[i - 1] * factor + gap;
    if (next > y) break;
    top = next;
    page = i;
  }
  return { page, local: (y - top) / factor };
}

export function contentY(a: Anchor, heights: number[], factor: number, pad: number, gap: number): number {
  let top = pad;
  for (let i = 0; i < a.page; i++) top += heights[i] * factor + gap;
  return top + a.local * factor;
}
