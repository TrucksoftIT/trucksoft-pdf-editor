import { memo, useEffect, useState } from 'react';
import { BOX_RGB, MARKER_OPACITY, MARKER_RGB, PEN_RGB, type Item } from '../model/types';
import { LINE_WIDTH, markPath, markStrokeWidth } from '../draw/marks';
import { strokeOutlinePath } from '../draw/strokes';
import { cssRgb } from '../lib/color';

export const FONT_FAMILY = "'Noto Sans', sans-serif";

interface Props {
  item: Item;
  selected: boolean;
  // The item is being edited in a text draft; it must not draw twice.
  hidden?: boolean;
  // The eraser is about to remove this stroke: show it faded until the gesture ends.
  erasing?: boolean;
}

function useObjectUrl(bytes: Uint8Array, mime: string): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([bytes], { type: mime }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [bytes, mime]);
  return url;
}

function ImageShape({ item }: { item: Extract<Item, { kind: 'image' }> }) {
  const url = useObjectUrl(item.bytes, item.mime);
  if (!url) return null;
  const { x, y, w, h } = item.rect;
  return <image href={url} x={x} y={y} width={w} height={h} preserveAspectRatio="none" />;
}

// Everything is drawn in view points (the SVG's viewBox is the page's view size), so what you see
// is what the exporter writes: same baseline, same Noto Sans, same vector paths.
function Shape({ item }: { item: Item }) {
  switch (item.kind) {
    case 'text':
      return (
        // No kerning: pdf-lib's drawText does not apply the font's kerning (GPOS), so neither may we.
        <text x={item.x} y={item.baselineY} fontSize={item.fontSize} fontFamily={FONT_FAMILY} fill={cssRgb(PEN_RGB[item.color])} style={{ whiteSpace: 'pre', fontKerning: 'none' }}>
          {item.text}
        </text>
      );
    case 'ink':
      return (
        <g transform={`translate(${item.rect.x} ${item.rect.y}) scale(${item.rect.w / item.ink.box.w})`} fill={cssRgb(PEN_RGB[item.color])}>
          {item.ink.paths.map((d, i) => <path key={i} d={d} />)}
        </g>
      );
    case 'image':
      return <ImageShape item={item} />;
    case 'tick':
    case 'cross':
    case 'rect':
      return (
        <path
          d={markPath(item.kind, item.rect.w, item.rect.h)}
          transform={`translate(${item.rect.x} ${item.rect.y})`}
          // SVG paints the fill first, then the stroke: the same order as the exported PDF.
          fill={item.kind === 'rect' && item.fill ? cssRgb(BOX_RGB[item.fill]) : 'none'}
          stroke={item.color === null ? 'none' : cssRgb(BOX_RGB[item.color])}
          strokeWidth={markStrokeWidth(item.kind, item.rect.h)}
          strokeLinecap="round"
        />
      );
    case 'line':
      return <line x1={item.from.x} y1={item.from.y} x2={item.to.x} y2={item.to.y} stroke={cssRgb(PEN_RGB[item.color])} strokeWidth={LINE_WIDTH} />;
    case 'stroke': {
      const d = strokeOutlinePath(item.points, item.width, item.tool);
      if (!d) return null;
      if (item.tool === 'pen') return <path d={d} fill={cssRgb(PEN_RGB[item.color])} />;
      // Opacity and Multiply sit on the item's own group (see ItemView), so they apply to the item as a whole.
      return <path d={d} fill={cssRgb(MARKER_RGB[item.color])} />;
    }
  }
}

// Display only. Grabbing is done by HTML hit areas in ItemLayer: touch-action is not reliably
// honoured on SVG shapes, and without it a one-finger drag on an item would scroll the page.
// Memoised because a stroke in progress re-renders the layer on every pointer move, and each
// finished stroke would otherwise recompute its outline each time.
export const ItemView = memo(function ItemView({ item, selected, hidden, erasing }: Props) {
  const data: Record<string, string | number | undefined> = {
    'data-item-id': item.id,
    'data-kind': item.kind,
    'data-selected': selected ? 'true' : undefined,
    'data-erasing': erasing ? 'true' : undefined,
  };
  if (item.kind === 'text') {
    data['data-baseline'] = item.baselineY;
    data['data-x'] = item.x;
    data['data-font-size'] = item.fontSize;
  }
  if ('color' in item) data['data-color'] = item.color ?? 'none';
  if (item.kind === 'rect') data['data-fill'] = item.fill ?? 'none';
  const marker = item.kind === 'stroke' && item.tool === 'marker';
  // Multiply keeps the page's text readable through a marker, as in the exported PDF.
  const opacity = (marker ? MARKER_OPACITY : 1) * (erasing ? 0.3 : 1);
  return (
    <g {...data} style={{ display: hidden ? 'none' : undefined, opacity: opacity === 1 ? undefined : opacity, mixBlendMode: marker ? 'multiply' : undefined }}>
      <Shape item={item} />
    </g>
  );
});
