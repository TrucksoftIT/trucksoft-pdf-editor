import type { Item, Point, ViewRect } from '../model/types';

// Pure geometry for selecting, moving and resizing items in view points. Kept out of the
// components so the maths can be unit-tested without a browser.

// Text has no stored box; these approximate Noto Sans' cap-to-descender extent around the baseline.
const TEXT_ABOVE = 0.95;
const TEXT_HEIGHT = 1.25;
export const MIN_SIZE = 8;
export const MIN_FONT = 6;
export const MAX_FONT = 96;

export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'from' | 'to';

export function itemBounds(item: Item, textWidth = 0): ViewRect {
  switch (item.kind) {
    case 'text':
      return { x: item.x, y: item.baselineY - TEXT_ABOVE * item.fontSize, w: textWidth, h: TEXT_HEIGHT * item.fontSize };
    case 'line': {
      const x = Math.min(item.from.x, item.to.x);
      const y = Math.min(item.from.y, item.to.y);
      return { x, y, w: Math.abs(item.from.x - item.to.x), h: Math.abs(item.from.y - item.to.y) };
    }
    case 'stroke': {
      if (!item.points.length) return { x: 0, y: 0, w: 0, h: 0 };
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of item.points) {
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    default:
      return item.rect;
  }
}

export function handlesFor(item: Item): Handle[] {
  if (item.kind === 'line') return ['from', 'to'];
  if (item.kind === 'stroke') return [];
  return ['nw', 'ne', 'sw', 'se'];
}

export function handlePoint(item: Item, handle: Handle, b: ViewRect): Point {
  if (item.kind === 'line') return handle === 'from' ? item.from : item.to;
  return { x: handle === 'nw' || handle === 'sw' ? b.x : b.x + b.w, y: handle === 'nw' || handle === 'ne' ? b.y : b.y + b.h };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Keeps the whole box on its page; a box larger than the page is left unclamped on that axis.
export function movePatch(item: Item, dx: number, dy: number, page: { w: number; h: number }, textWidth = 0): Partial<Item> {
  const b = itemBounds(item, textWidth);
  const cx = b.w <= page.w ? clamp(dx, -b.x, page.w - (b.x + b.w)) : dx;
  const cy = b.h <= page.h ? clamp(dy, -b.y, page.h - (b.y + b.h)) : dy;
  switch (item.kind) {
    case 'text': return { x: item.x + cx, baselineY: item.baselineY + cy };
    case 'line': return { from: { x: item.from.x + cx, y: item.from.y + cy }, to: { x: item.to.x + cx, y: item.to.y + cy } };
    case 'stroke': return { points: item.points.map((p) => ({ ...p, x: p.x + cx, y: p.y + cy })) } as Partial<Item>;
    default: return { rect: { ...item.rect, x: item.rect.x + cx, y: item.rect.y + cy } };
  }
}

const keepsAspect = (item: Item) => item.kind === 'image' || item.kind === 'ink' || item.kind === 'text';

// `start` is the item as it was when the drag began, so the result never accumulates rounding.
export function resizePatch(start: Item, handle: Handle, to: Point, textWidth = 0): Partial<Item> {
  if (start.kind === 'line') return handle === 'from' ? { from: to } : { to };
  if (start.kind === 'stroke') return {};
  const b = itemBounds(start, textWidth);
  if (b.w <= 0 || b.h <= 0) return {};
  // The corner opposite the dragged one stays put.
  const ax = handle === 'nw' || handle === 'sw' ? b.x + b.w : b.x;
  const ay = handle === 'nw' || handle === 'ne' ? b.y + b.h : b.y;
  const sx = handle === 'nw' || handle === 'sw' ? -1 : 1;
  const sy = handle === 'nw' || handle === 'ne' ? -1 : 1;
  let w = Math.max(MIN_SIZE, (to.x - ax) * sx);
  let h = Math.max(MIN_SIZE, (to.y - ay) * sy);
  if (keepsAspect(start)) {
    let s = Math.max(w / b.w, h / b.h);
    if (start.kind === 'text') s = clamp(s, MIN_FONT / start.fontSize, MAX_FONT / start.fontSize);
    else s = Math.max(s, MIN_SIZE / Math.min(b.w, b.h));
    w = b.w * s;
    h = b.h * s;
  }
  const rect: ViewRect = { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h };
  if (start.kind === 'text') {
    const s = h / b.h;
    return { x: rect.x, baselineY: rect.y + (start.baselineY - b.y) * s, fontSize: Math.round(start.fontSize * s * 10) / 10 };
  }
  return { rect };
}
