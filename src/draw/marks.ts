// Tick, cross and box shapes plus line weight, shared by the exporter and the on-screen layer so
// the page shows exactly the vector paths that get written to the PDF (never font glyphs).
export type MarkKind = 'tick' | 'cross' | 'rect';

export const LINE_WIDTH = 1.5;

// Path in rect-local view coordinates (y down) for a w x h box.
export function markPath(kind: MarkKind, w: number, h: number): string {
  if (kind === 'tick') return `M${0.15 * w} ${0.55 * h} L${0.4 * w} ${0.85 * h} L${0.85 * w} ${0.15 * h}`;
  if (kind === 'cross') return `M${0.15 * w} ${0.15 * h} L${0.85 * w} ${0.85 * h} M${0.85 * w} ${0.15 * h} L${0.15 * w} ${0.85 * h}`;
  return `M0 0 L${w} 0 L${w} ${h} L0 ${h} Z`;
}

export function markStrokeWidth(kind: MarkKind, h: number): number {
  return kind === 'rect' ? 1.5 : 0.12 * h;
}
