import type { Point, ViewRect } from '../model/types';

export type ScreenBox = { left: number; top: number; right: number; bottom: number };

// The page the user is looking at is the one covering most of the scroller, not the first or the
// one under the top edge: on a phone two pages are often half in view.
export function pickCurrentPage(
  scroller: ScreenBox,
  pages: { index: number; box: ScreenBox; zoom: number }[],
): { page: number; centre: Point } | null {
  let best: { page: number; centre: Point; area: number } | null = null;
  for (const p of pages) {
    const l = Math.max(scroller.left, p.box.left);
    const r = Math.min(scroller.right, p.box.right);
    const t = Math.max(scroller.top, p.box.top);
    const b = Math.min(scroller.bottom, p.box.bottom);
    if (r <= l || b <= t) continue;
    const area = (r - l) * (b - t);
    if (!best || area > best.area) {
      best = { page: p.index, area, centre: { x: ((l + r) / 2 - p.box.left) / p.zoom, y: ((t + b) / 2 - p.box.top) / p.zoom } };
    }
  }
  return best && { page: best.page, centre: best.centre };
}

// Largest rect of the given aspect (w / h) that fits in `box`, centred in it.
export function fitInto(box: ViewRect, aspect: number): ViewRect {
  let w = box.w;
  let h = w / aspect;
  if (h > box.h) {
    h = box.h;
    w = h * aspect;
  }
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

// A w x h item centred on `centre`, kept inside the page (and shrunk, aspect kept, if it is bigger).
export function placeCentred(centre: Point, w: number, h: number, page: { w: number; h: number }): ViewRect {
  const k = Math.min(1, page.w / w, page.h / h);
  const rw = w * k;
  const rh = h * k;
  return {
    x: Math.min(page.w - rw, Math.max(0, centre.x - rw / 2)),
    y: Math.min(page.h - rh, Math.max(0, centre.y - rh / 2)),
    w: rw,
    h: rh,
  };
}
