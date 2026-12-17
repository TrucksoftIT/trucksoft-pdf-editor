import { getStroke } from 'perfect-freehand';
import type { StrokePoint } from '../model/types';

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
