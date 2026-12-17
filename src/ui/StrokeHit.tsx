import { useMemo, type HTMLAttributes } from 'react';
import type { Item } from '../model/types';
import { strokeOutlinePath } from '../draw/strokes';
import { itemBounds } from './itemGeometry';

type Props = HTMLAttributes<HTMLDivElement> & {
  item: Extract<Item, { kind: 'stroke' }>;
  zoom: number;
  minHit: number; // px: the thinnest grab area, so a hairline is still easy to tap
};

// A stroke's bounding box is mostly empty (a diagonal line, a circle round some text), so a plain
// box would swallow taps meant for items beneath it. Clipping the div to the stroke's own fattened
// outline keeps the grab area on the line while still being an HTML element, where touch-action
// is honoured (it is not reliably on SVG shapes).
export function StrokeHit({ item, zoom, minHit, ...rest }: Props) {
  const geometry = useMemo(() => {
    const b = itemBounds(item);
    const thick = Math.max(item.width * zoom, minHit);
    const pad = thick / 2;
    const left = b.x * zoom - pad;
    const top = b.y * zoom - pad;
    const local = item.points.map((p) => ({ x: (p.x - b.x) * zoom + pad, y: (p.y - b.y) * zoom + pad, pressure: 0.5 }));
    // 'marker' settings keep a constant thickness, so the hit area never thins out with pressure.
    const d = strokeOutlinePath(local, thick, 'marker');
    return { left, top, width: b.w * zoom + thick, height: b.h * zoom + thick, d };
  }, [item.points, item.width, zoom, minHit]);

  if (!geometry.d) return null;
  const { d, ...box } = geometry;
  return <div {...rest} style={{ ...box, clipPath: `path("${d}")` }} />;
}
