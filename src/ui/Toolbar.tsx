import { useState } from 'react';
import { MARKER_RGB, MARKER_WIDTHS, PEN_RGB, PEN_WIDTHS, type MarkerColor, type PenColor } from '../model/types';
import { cssRgb } from '../lib/color';
import { ColorPicker } from './ColorPicker';
import { WidthPicker } from './WidthPicker';
import type { MarkerStyle, PenStyle } from './drawStyle';

export type Tool = 'select' | 'text' | 'date' | 'tick' | 'cross' | 'line' | 'rect' | 'pen' | 'marker' | 'eraser';

const TOOLS: { tool: Tool; label: string }[] = [
  { tool: 'select', label: 'Select' },
  { tool: 'text', label: 'Text' },
  { tool: 'date', label: 'Date' },
  { tool: 'tick', label: 'Tick' },
  { tool: 'cross', label: 'Cross' },
  { tool: 'line', label: 'Line' },
  { tool: 'rect', label: 'Box' },
];

interface Props {
  tool: Tool;
  onTool: (t: Tool) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canDelete: boolean;
  onDelete: () => void;
  // Colour shown only when it means something: a mark tool is active or a coloured item is selected.
  color: PenColor | null;
  onColor: (c: PenColor) => void;
  // Set while a marker stroke is selected: it has its own palette.
  markerColor: MarkerColor | null;
  onMarkerColor: (c: MarkerColor) => void;
  pen: PenStyle;
  marker: MarkerStyle;
  onPen: (patch: Partial<PenStyle>) => void;
  onMarker: (patch: Partial<MarkerStyle>) => void;
  // Actions rather than tools: each opens something and the tool goes back to Select once placed.
  onSign: () => void;
  onImage: () => void;
}

export function Toolbar(p: Props) {
  // Pen and Marker keep their palette tucked away until asked for, so the toolbar stays small on a phone.
  const [optionsFor, setOptionsFor] = useState<'pen' | 'marker' | null>(null);

  const pick = (t: Tool) => {
    // Tapping the active drawing tool again opens (or closes) its options.
    if ((t === 'pen' || t === 'marker') && p.tool === t) setOptionsFor(optionsFor === t ? null : t);
    else setOptionsFor(null);
    p.onTool(t);
  };
  const openOptions = (t: 'pen' | 'marker') => {
    setOptionsFor(p.tool === t && optionsFor === t ? null : t);
    p.onTool(t);
  };
  const showing = p.tool === 'pen' || p.tool === 'marker' ? (optionsFor === p.tool ? p.tool : null) : null;

  const split = (t: 'pen' | 'marker', label: string, swatch: string) => (
    <span className="tool-split" key={t}>
      <button type="button" aria-pressed={p.tool === t} onClick={() => pick(t)}>
        {label}
        <span className="tool-dot" aria-hidden="true" style={{ background: swatch }} />
      </button>
      <button type="button" className="tool-more" aria-label={`${label} options`} aria-expanded={showing === t} aria-pressed={p.tool === t} onClick={() => openOptions(t)}>
        ▾
      </button>
    </span>
  );

  return (
    <div className="toolbar" role="toolbar" aria-label="Tools">
      <div className="tool-row">
        {TOOLS.map(({ tool, label }) => (
          <button key={tool} type="button" aria-pressed={p.tool === tool} onClick={() => pick(tool)}>
            {label}
          </button>
        ))}
        {split('pen', 'Pen', cssRgb(PEN_RGB[p.pen.color]))}
        {split('marker', 'Marker', cssRgb(MARKER_RGB[p.marker.color]))}
        <button type="button" aria-pressed={p.tool === 'eraser'} onClick={() => pick('eraser')}>Eraser</button>
        <button type="button" onClick={p.onSign}>Sign</button>
        <button type="button" onClick={p.onImage}>Image</button>
      </div>
      <div className="tool-row tool-row-actions">
        {/* Pinned: on a phone the options beside it scroll, but Delete must never be pushed off screen. */}
        <div className="tool-actions">
          <button type="button" onClick={p.onUndo} disabled={!p.canUndo}>Undo</button>
          <button type="button" onClick={p.onRedo} disabled={!p.canRedo}>Redo</button>
          {p.canDelete && <button type="button" className="danger" onClick={p.onDelete}>Delete</button>}
        </div>
        <div className="tool-options">
          {showing === 'pen' && (
            <>
              <ColorPicker palette={PEN_RGB} value={p.pen.color} onChange={(color) => p.onPen({ color })} />
              <WidthPicker widths={PEN_WIDTHS} value={p.pen.width} onChange={(width) => p.onPen({ width })} />
            </>
          )}
          {showing === 'marker' && (
            <>
              <ColorPicker palette={MARKER_RGB} value={p.marker.color} onChange={(color) => p.onMarker({ color })} />
              <WidthPicker widths={MARKER_WIDTHS} value={p.marker.width} onChange={(width) => p.onMarker({ width })} />
            </>
          )}
          {!showing && p.markerColor && <ColorPicker palette={MARKER_RGB} value={p.markerColor} onChange={p.onMarkerColor} />}
          {!showing && !p.markerColor && p.color && <ColorPicker palette={PEN_RGB} value={p.color} onChange={p.onColor} />}
        </div>
      </div>
    </div>
  );
}
