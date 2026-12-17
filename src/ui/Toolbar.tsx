import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  Eraser,
  Highlighter,
  Image as ImageIcon,
  MousePointer2,
  Pencil,
  Redo2,
  Signature,
  Slash,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { MARKER_RGB, MARKER_WIDTHS, PEN_RGB, PEN_WIDTHS, type BoxColor, type MarkerColor, type PenColor } from '../model/types';
import { cssRgb } from '../lib/color';
import { ColorPicker } from './ColorPicker';
import { BoxColorPicker } from './BoxColorPicker';
import { WidthPicker } from './WidthPicker';
import { IconButton } from './IconButton';
import { PHONE_LAYOUT, useMediaQuery } from './useMediaQuery';
import type { MarkerStyle, PenStyle } from './drawStyle';

export type Tool = 'select' | 'text' | 'date' | 'tick' | 'cross' | 'line' | 'rect' | 'pen' | 'marker' | 'eraser';

// Single-key shortcuts (no modifier), shown in the tooltips. Editor ignores them while typing.
export const TOOL_KEYS: Record<string, Tool> = { v: 'select', t: 'text', p: 'pen', m: 'marker', e: 'eraser' };

type Action = 'sign' | 'image';
type Entry = { label: string; tip?: string; icon: LucideIcon } & ({ tool: Tool } | { action: Action });
type GroupId = 'text' | 'draw' | 'insert';
interface Group {
  id: GroupId;
  label: string;
  entries: Entry[];
}

const SELECT: Entry = { tool: 'select', label: 'Select', tip: 'Select (V)', icon: MousePointer2 };
const GROUPS: Group[] = [
  {
    id: 'text',
    label: 'Text',
    entries: [
      { tool: 'text', label: 'Text', tip: 'Text (T)', icon: Type },
      { tool: 'date', label: 'Date', tip: "Today's date", icon: Calendar },
      { tool: 'tick', label: 'Tick', icon: Check },
      { tool: 'cross', label: 'Cross', icon: X },
    ],
  },
  {
    id: 'draw',
    label: 'Draw',
    entries: [
      { tool: 'pen', label: 'Pen', tip: 'Pen (P)', icon: Pencil },
      { tool: 'marker', label: 'Marker', tip: 'Marker (M)', icon: Highlighter },
      { tool: 'eraser', label: 'Eraser', tip: 'Eraser (E)', icon: Eraser },
      { tool: 'line', label: 'Line', icon: Slash },
      { tool: 'rect', label: 'Box', icon: Square },
    ],
  },
  {
    id: 'insert',
    label: 'Insert',
    entries: [
      { action: 'sign', label: 'Signature', tip: 'My signatures', icon: Signature },
      { action: 'image', label: 'Image', icon: ImageIcon },
    ],
  },
];

const groupOf = (t: Tool) => GROUPS.find((g) => g.entries.some((e) => 'tool' in e && e.tool === t));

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
  // A box's outline and fill (null = none); undefined when neither the Box tool nor a box is in use.
  // They replace the plain colour picker, since a box's colours can also be white or absent.
  boxOutline?: BoxColor | null;
  onBoxOutline: (c: BoxColor | null) => void;
  fill?: BoxColor | null;
  onFill: (c: BoxColor | null) => void;
  boxNote?: string | null;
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

// Desktop: every group is a white pill in one row under the top bar. Phone: a bottom bar of
// Select, the three groups and Undo; a group opens a one-row tray of its tools just above the bar,
// so the pages keep most of a small screen. Both use the same buttons with the same names.
export function Toolbar(p: Props) {
  const phone = useMediaQuery(PHONE_LAYOUT);
  // Pen and Marker keep their palette tucked away until asked for, so the toolbar stays small.
  const [optionsFor, setOptionsFor] = useState<'pen' | 'marker' | null>(null);
  const [tray, setTray] = useState<GroupId | null>(null);
  // What each phone group button shows when none of its tools is active: the one last chosen there.
  const [lastIn, setLastIn] = useState<Partial<Record<GroupId, Entry>>>({});
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const g = groupOf(p.tool);
    if (g) setLastIn((cur) => ({ ...cur, [g.id]: g.entries.find((e) => 'tool' in e && e.tool === p.tool) }));
  }, [p.tool]);

  useEffect(() => {
    if (!phone) setTray(null);
  }, [phone]);

  useEffect(() => {
    // A tap anywhere outside the toolbar puts an open tray away.
    if (!tray) return;
    const away = (e: PointerEvent) => {
      if (bar.current && !bar.current.contains(e.target as Node)) setTray(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [tray]);

  const pick = (t: Tool) => {
    // Tapping the active drawing tool again opens (or closes) its options.
    if ((t === 'pen' || t === 'marker') && p.tool === t) setOptionsFor(optionsFor === t ? null : t);
    else setOptionsFor(null);
    setTray(null);
    p.onTool(t);
  };
  const openOptions = (t: 'pen' | 'marker') => {
    setOptionsFor(p.tool === t && optionsFor === t ? null : t);
    setTray(null);
    p.onTool(t);
  };
  const act = (e: Entry & { action: Action }) => {
    setTray(null);
    setLastIn((cur) => ({ ...cur, insert: e }));
    if (e.action === 'sign') p.onSign();
    else p.onImage();
  };
  const showing = p.tool === 'pen' || p.tool === 'marker' ? (optionsFor === p.tool ? p.tool : null) : null;

  const swatch = (t: Tool) => (t === 'pen' ? cssRgb(PEN_RGB[p.pen.color]) : t === 'marker' ? cssRgb(MARKER_RGB[p.marker.color]) : null);

  const entryButton = (e: Entry) => {
    if ('action' in e) return <IconButton key={e.label} label={e.label} tip={e.tip} icon={e.icon} onClick={() => act(e)} />;
    const dot = swatch(e.tool);
    const btn = (
      <IconButton key={e.label} label={e.label} tip={e.tip} icon={e.icon} aria-pressed={p.tool === e.tool} onClick={() => pick(e.tool)}>
        {dot && <span className="tool-dot" aria-hidden="true" style={{ background: dot }} />}
      </IconButton>
    );
    if (e.tool !== 'pen' && e.tool !== 'marker') return btn;
    const t = e.tool;
    return (
      <span className="tool-split" key={e.label}>
        {btn}
        <IconButton
          label={`${e.label} options`}
          tip={`${e.label} colour and thickness`}
          icon={ChevronDown}
          className="tool-more"
          aria-expanded={showing === t}
          onClick={() => openOptions(t)}
        />
      </span>
    );
  };

  let options: ReactNode = null;
  if (showing === 'pen') {
    options = (
      <>
        <ColorPicker palette={PEN_RGB} value={p.pen.color} onChange={(color) => p.onPen({ color })} />
        <WidthPicker widths={PEN_WIDTHS} value={p.pen.width} onChange={(width) => p.onPen({ width })} />
      </>
    );
  } else if (showing === 'marker') {
    options = (
      <>
        <ColorPicker palette={MARKER_RGB} value={p.marker.color} onChange={(color) => p.onMarker({ color })} />
        <WidthPicker widths={MARKER_WIDTHS} value={p.marker.width} onChange={(width) => p.onMarker({ width })} />
      </>
    );
  } else if (p.markerColor) {
    options = <ColorPicker palette={MARKER_RGB} value={p.markerColor} onChange={p.onMarkerColor} />;
  } else if (p.boxOutline !== undefined && p.fill !== undefined) {
    options = (
      <>
        <BoxColorPicker part="Outline" className="box-colors" value={p.boxOutline} onChange={p.onBoxOutline} />
        <BoxColorPicker part="Fill" className="box-colors" value={p.fill} onChange={p.onFill} />
        {p.boxNote && <span className="box-note" role="status">{p.boxNote}</span>}
      </>
    );
  } else if (p.color) {
    options = <ColorPicker palette={PEN_RGB} value={p.color} onChange={p.onColor} />;
  }

  const undo = (tip: string) => (
    <IconButton label="Undo" tip={tip} icon={Undo2} onClick={() => { setTray(null); p.onUndo(); }} disabled={!p.canUndo} />
  );
  const redo = <IconButton label="Redo" tip="Redo (Ctrl+Y)" icon={Redo2} onClick={p.onRedo} disabled={!p.canRedo} />;
  const del = <IconButton label="Delete" icon={Trash2} className="danger" onClick={p.onDelete} disabled={!p.canDelete} />;

  if (!phone) {
    return (
      <div className="toolbar toolbar-desk" role="toolbar" aria-label="Tools">
        <div className="pill">{entryButton(SELECT)}</div>
        {GROUPS.map((g) => (
          <div className="pill" role="group" aria-labelledby={`group-${g.id}`} key={g.id}>
            <span className="group-label" id={`group-${g.id}`}>{g.label}</span>
            {g.entries.map(entryButton)}
          </div>
        ))}
        {options && <div className="pill tool-options">{options}</div>}
        {/* Always in the same place, so Delete is never hunted for. */}
        <div className="pill tool-actions">
          {undo('Undo (Ctrl+Z)')}
          {redo}
          {del}
        </div>
      </div>
    );
  }

  const open = GROUPS.find((g) => g.id === tray);
  // Above the bar: the open tray, or else what the current tool or selection needs (colours,
  // Redo, Delete). Delete is pinned beside the options so it never scrolls off a narrow screen.
  let context: ReactNode = null;
  if (open) {
    context = (
      <div className="tool-context tool-tray" role="group" aria-label={`${open.label} tools`}>
        {open.entries.map(entryButton)}
      </div>
    );
  } else if (options || p.canRedo || p.canDelete) {
    context = (
      <div className="tool-context">
        <div className="tool-options">{options}</div>
        {(p.canRedo || p.canDelete) && (
          <div className="tool-actions">
            {p.canRedo && redo}
            {p.canDelete && del}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="toolbar toolbar-phone" role="toolbar" aria-label="Tools" ref={bar}>
      {context}
      <div className="tool-bar">
        <IconButton label="Select" icon={MousePointer2} aria-pressed={p.tool === 'select'} onClick={() => pick('select')} />
        {GROUPS.map((g) => {
          const current = g.entries.find((e) => 'tool' in e && e.tool === p.tool);
          const shown = current ?? lastIn[g.id] ?? g.entries[0];
          return (
            <IconButton
              key={g.id}
              label={`${g.label} group`}
              tip={current ? `${g.label}: ${current.label}` : g.label}
              icon={shown.icon}
              active={!!current || tray === g.id}
              aria-expanded={tray === g.id}
              onClick={() => setTray(tray === g.id ? null : g.id)}
            />
          );
        })}
        {undo('Undo')}
      </div>
    </div>
  );
}
