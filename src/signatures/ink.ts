import { getStroke } from 'perfect-freehand';
import { outlineToPath } from '../draw/strokes';
import type { InkData, StrokePoint } from '../model/types';

// One setting object shared by DrawPad's live canvas and the saved ink, so what you see while
// signing is exactly what gets stored and exported.
export const SIGNATURE_STROKE = { size: 3, thinning: 0.6, smoothing: 0.5 };

export function signatureOutline(points: StrokePoint[]): number[][] {
  return getStroke(
    points.map((p) => [p.x, p.y, p.pressure]),
    SIGNATURE_STROKE,
  );
}

// Paths are the filled outlines (not centre lines), translated so the outlines' bounding box
// (stroke width included) starts at (margin, margin). The exporter scales by rect.w / box.w.
export function strokesToInk(strokes: StrokePoint[][], margin = 4): InkData {
  const outlines = strokes.map(signatureOutline).filter((o) => o.length > 0);
  if (outlines.length === 0) return { paths: [], box: { w: margin * 2, h: margin * 2 } };

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const o of outlines) {
    for (const [x, y] of o) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const dx = margin - minX;
  const dy = margin - minY;
  const paths = outlines.map((o) => outlineToPath(o.map(([x, y]) => [x + dx, y + dy])));
  return { paths, box: { w: maxX - minX + margin * 2, h: maxY - minY + margin * 2 } };
}
