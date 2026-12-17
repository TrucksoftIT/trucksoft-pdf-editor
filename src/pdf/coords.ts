import type { PageGeom, Point } from '../model/types';

// Items live in "view space" (points, top-left origin, page /Rotate already applied) so zoom and
// rotation never move them. Only the exporter converts to PDF user space, where y points up and
// the visible area is the CropBox, which need not start at (0,0).

export function viewSize(g: PageGeom): { w: number; h: number } {
  const { width, height } = g.box;
  return g.rotation === 90 || g.rotation === 270 ? { w: height, h: width } : { w: width, h: height };
}

export function viewToPdf(p: Point, g: PageGeom): Point {
  const { x: x0, y: y0, width: W, height: H } = g.box;
  switch (g.rotation) {
    case 0: return { x: x0 + p.x, y: y0 + H - p.y };
    case 90: return { x: x0 + p.y, y: y0 + p.x };
    case 180: return { x: x0 + W - p.x, y: y0 + p.y };
    case 270: return { x: x0 + W - p.y, y: y0 + H - p.x };
  }
}

export function pdfToView(p: Point, g: PageGeom): Point {
  const { x: x0, y: y0, width: W, height: H } = g.box;
  switch (g.rotation) {
    case 0: return { x: p.x - x0, y: y0 + H - p.y };
    case 90: return { x: p.y - y0, y: p.x - x0 };
    case 180: return { x: x0 + W - p.x, y: p.y - y0 };
    case 270: return { x: y0 + H - p.y, y: x0 + W - p.x };
  }
}
