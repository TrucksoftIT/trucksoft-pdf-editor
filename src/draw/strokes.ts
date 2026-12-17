import { getStroke } from 'perfect-freehand';
import type { Item, Point, StrokePoint } from '../model/types';

// Shared by the editor overlay and the exporter so the screen and the saved PDF draw the identical
// shape. Coordinates are view points; the exporter anchors the path at the page's view origin.

const PEN = { thinning: 0.5, smoothing: 0.5, streamline: 0.5 };
// Marker keeps a constant thickness (no pressure), like Edge's highlighter.
const MARKER = { thinning: 0, smoothing: 0.5, streamline: 0.5, simulatePressure: false };

const f = (n: number) => Math.round(n * 100) / 100;

export function strokeOutlinePath(points: StrokePoint[], width: number, tool: 'pen' | 'marker'): string {
  if (points.length === 0) return '';
  const input = points.map((p) => [p.x, p.y, p.pressure]);
  const outline = getStroke(input, { size: width, ...(tool === 'pen' ? PEN : MARKER) });
  if (outline.length === 0) return '';
  return outlineToPath(outline);
}

// Exported so signature ink serialises its outlines exactly like pen strokes do.
export function outlineToPath(outline: number[][]): string {
  if (outline.length === 0) return '';
  // Quadratic midpoint smoothing, the form perfect-freehand documents for SVG output.
  const d: string[] = [`M${f(outline[0][0])} ${f(outline[0][1])}`, 'Q'];
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    d.push(`${f(x0)} ${f(y0)} ${f((x0 + x1) / 2)} ${f((y0 + y1) / 2)}`);
  }
  d.push('Z');
  return d.join(' ');
}

// View points, before zoom. Callers may widen it on touch screens, where a finger is far coarser.
export const ERASER_RADIUS = 6;

type Stroke = Extract<Item, { kind: 'stroke' }>;

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

// Closest approach of two segments: zero when they cross, otherwise it is always at an endpoint.
function distSegments(a: Point, b: Point, c: Point, d: Point): number {
  if (segmentsCross(a, b, c, d)) return 0;
  return Math.min(distToSegment(a, c, d), distToSegment(b, c, d), distToSegment(c, a, b), distToSegment(d, a, b));
}

// The stroke's thickness is its nominal width: pressure thinning only makes the drawn line
// narrower, so this never misses a visible part of it.
export function strokeHit(item: Stroke, p: Point, radius: number): boolean {
  const reach = item.width / 2 + radius;
  const pts = item.points;
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= reach;
  for (let i = 1; i < pts.length; i++) {
    if (distToSegment(p, pts[i - 1], pts[i]) <= reach) return true;
  }
  return false;
}

// Segment against segment, not just sampled points: a fast drag leaves samples far apart and would
// otherwise step over a thin line.
export function strokesHitByPath(items: Item[], page: number, path: Point[], radius: number): string[] {
  if (path.length === 0) return [];
  // A tap is a zero-length segment.
  const eraser = path.length === 1 ? [path[0], path[0]] : path;
  const hits: string[] = [];
  for (const it of items) {
    if (it.kind !== 'stroke' || it.page !== page || it.points.length === 0) continue;
    const reach = it.width / 2 + radius;
    const pts = it.points;
    const sp = pts.length === 1 ? [pts[0], pts[0]] : pts;
    let hit = false;
    for (let i = 0; i < eraser.length - 1 && !hit; i++) {
      const a = eraser[i];
      const b = eraser[i + 1];
      // Cheap reject on bounding boxes before walking every stroke segment.
      for (let j = 1; j < sp.length; j++) {
        if (
          Math.max(a.x, b.x) + reach < Math.min(sp[j - 1].x, sp[j].x) || Math.min(a.x, b.x) - reach > Math.max(sp[j - 1].x, sp[j].x) ||
          Math.max(a.y, b.y) + reach < Math.min(sp[j - 1].y, sp[j].y) || Math.min(a.y, b.y) - reach > Math.max(sp[j - 1].y, sp[j].y)
        ) continue;
        if (distSegments(a, b, sp[j - 1], sp[j]) <= reach) {
          hit = true;
          break;
        }
      }
    }
    if (hit) hits.push(it.id);
  }
  return hits;
}

// A highlighter goes under the text and signatures it marks. The screen and the exporter both draw
// in this order so what you see is what you save.
export function markersFirst<T extends Item>(items: T[]): T[] {
  const isMarker = (i: Item) => i.kind === 'stroke' && i.tool === 'marker';
  return [...items.filter(isMarker), ...items.filter((i) => !isMarker(i))];
}
