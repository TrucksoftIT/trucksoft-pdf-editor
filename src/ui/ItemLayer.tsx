import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Action } from '../model/history';
import type { BoxColor, Item, PenColor, Point, ViewRect } from '../model/types';
import { formatDate } from '../lib/date';
import { newId } from '../lib/id';
import { markersFirst } from '../draw/strokes';
import { DrawLayer } from './DrawLayer';
import type { MarkerStyle, PenStyle } from './drawStyle';
import { ItemView } from './ItemView';
import { StrokeHit } from './StrokeHit';
import { TextDraft, type Draft } from './TextDraft';
import { handlePoint, handlesFor, itemBounds, movePatch, resizePatch, type Handle } from './itemGeometry';
import type { Tool } from './Toolbar';

export type Snap = { baselineY: number; fontSize: number };

interface Props {
  index: number;
  zoom: number;
  size: { w: number; h: number };
  items: Item[]; // this page's items, in z-order
  tool: Tool;
  color: PenColor;
  // The Box tool's outline and fill for new boxes; null = none.
  boxOutline: BoxColor | null;
  fill: BoxColor | null;
  pen: PenStyle;
  marker: MarkerStyle;
  onColor: (c: PenColor) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onTool: (t: Tool) => void;
  dispatch: Dispatch<Action>;
  // undefined = this page's text lines are not loaded yet (first text tap on the page).
  snapNow: (page: number, p: Point) => Snap | null | undefined;
  snapLater: (page: number, p: Point) => Promise<Snap | null>;
  // While a text box is open this holds its commit, so Save can finish it before reading the state.
  finishDraft: MutableRefObject<(() => Promise<void>) | null>;
  // Bumped when a pinch starts: any drag or drawing in progress is abandoned without a history entry.
  cancelEpoch: number;
}

const TAP_TOOLS: Tool[] = ['text', 'date', 'tick', 'cross'];
const MARK_SIZE = 16;
const DOUBLE_TAP_MS = 400;
const MOVE_SLOP_PX = 3;
const MIN_DRAW = 4; // pt; a drag shorter than this is a stray tap, not a line or box
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
// .handle sizes in styles.css.
const HANDLE_MOUSE = 22;
const HANDLE_TOUCH = 44;
// Screen px around a selected item's centre that its handles must leave free, so it can still be dragged.
const GRAB_FREE = 10;

// Corner handles sit on the corners, but on an item smaller than a handle (a tick is 16 pt, ~10 px at
// phone fit width) four 44 px handles would cover it completely and every drag would resize. Push
// each handle out along its diagonal just far enough to keep the centre grabbable.
function handleOffset(h: Handle, w: number, hgt: number, size: number): Point {
  if (h === 'from' || h === 'to') return { x: 0, y: 0 };
  const sx = h === 'nw' || h === 'sw' ? -1 : 1;
  const sy = h === 'nw' || h === 'ne' ? -1 : 1;
  const push = (extent: number) => Math.max(0, size / 2 + GRAB_FREE - extent / 2);
  return { x: sx * push(w), y: sy * push(hgt) };
}

// grab: where on the handle the pointer went down, relative to the corner it moves (view points), so a
// handle grabbed off-centre (or pushed out by handleOffset) does not make the corner jump.
type Drag = { pointerId: number; item: Item; handle?: Handle; grab: Point; startX: number; startY: number; moved: boolean; patch: Partial<Item> };
type Draw = { pointerId: number; from: Point };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function ItemLayer(p: Props) {
  const { index, zoom, size, tool, selectedId } = p;
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const [draft, setDraftState] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const commitJob = useRef<Promise<void> | null>(null);
  const pendingSnap = useRef<Promise<void> | null>(null);
  const setDraft = (d: Draft | null) => {
    draftRef.current = d;
    setDraftState(d);
  };

  const dragRef = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<{ id: string; patch: Partial<Item> } | null>(null);
  const drawRef = useRef<Draw | null>(null);
  const drewAt = useRef(-Infinity);
  const [drawing, setDrawing] = useState<Item | null>(null);
  // Pen/marker stroke in progress, and the strokes the eraser is currently over.
  const [live, setLive] = useState<Item | null>(null);
  const [erasing, setErasing] = useState<Set<string> | null>(null);
  const onErasing = (ids: string[] | null) => setErasing(ids && ids.length ? new Set(ids) : null);
  const lastClick = useRef<{ id: string; t: number } | null>(null);
  // A drag ends in a click on the item; that click must not count towards a double-tap.
  const suppressClick = useRef(false);

  // Text has no stored width; measure what the browser actually laid out.
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [fontEpoch, setFontEpoch] = useState(0);
  useEffect(() => {
    const bump = () => setFontEpoch((n) => n + 1);
    document.fonts?.addEventListener('loadingdone', bump);
    return () => document.fonts?.removeEventListener('loadingdone', bump);
  }, []);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let next: Record<string, number> | null = null;
    for (const it of p.items) {
      if (it.kind !== 'text') continue;
      const el = svg.querySelector(`[data-item-id="${it.id}"] text`) as SVGTextElement | null;
      const w = el && typeof el.getComputedTextLength === 'function' ? el.getComputedTextLength() : 0;
      if (Math.abs(w - (widths[it.id] ?? -1)) > 0.01) (next ??= { ...widths })[it.id] = w;
    }
    if (next) setWidths(next);
  }, [p.items, fontEpoch, widths]);

  // A pinch must not leave a half-moved item behind: revert without touching history.
  useEffect(() => {
    dragRef.current = null;
    drawRef.current = null;
    setPreview(null);
    setDrawing(null);
  }, [p.cancelEpoch]);

  const toView = (e: { clientX: number; clientY: number }): Point => {
    const r = rootRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };
  const onPage = (pt: Point): Point => ({ x: clamp(pt.x, 0, size.w), y: clamp(pt.y, 0, size.h) });

  const shown = (it: Item): Item => (preview && preview.id === it.id ? ({ ...it, ...preview.patch } as Item) : it);
  const widthOf = (it: Item) => widths[it.id] ?? 0;

  // --- creation by tap -------------------------------------------------------------------------

  function openDraft(pt: Point) {
    const base: Draft = {
      page: index, x: pt.x, baselineY: pt.y, fontSize: 12, color: p.color,
      text: tool === 'date' ? formatDate(new Date()) : '',
    };
    commitJob.current = null;
    const now = p.snapNow(index, pt);
    if (now) {
      setDraft({ ...base, baselineY: now.baselineY, fontSize: now.fontSize });
      return;
    }
    // Open at once so the keyboard shows within the tap (iOS refuses a late focus); the snap lands
    // a moment later and commit waits for it, so a fast Enter still gets the snapped baseline.
    setDraft(base);
    const opened = base;
    // A failed snap just means no snap: swallow it, or commit would await a rejected promise and the
    // typed text would be lost.
    const job: Promise<void> = p.snapLater(index, pt).then((snap) => {
      const d = draftRef.current;
      if (!snap || !d || d.editId || d.x !== opened.x || d.baselineY !== opened.baselineY) return;
      setDraft({ ...d, baselineY: snap.baselineY, fontSize: d.sizeTouched ? d.fontSize : snap.fontSize });
    }).catch(() => {}).then(() => {
      if (pendingSnap.current === job) pendingSnap.current = null;
    });
    pendingSnap.current = job;
  }

  function placeMark(kind: 'tick' | 'cross', pt: Point) {
    const r: ViewRect = {
      x: clamp(pt.x - MARK_SIZE / 2, 0, size.w - MARK_SIZE),
      y: clamp(pt.y - MARK_SIZE / 2, 0, size.h - MARK_SIZE),
      w: MARK_SIZE, h: MARK_SIZE,
    };
    const item: Item = { id: newId(), page: index, kind, rect: r, color: p.color };
    p.dispatch({ type: 'add', item });
    p.onSelect(item.id);
    p.onTool('select');
  }

  function onRootClick(e: React.MouseEvent) {
    // Releasing a drawn line/box fires a click on this layer; the page's "tap empty space clears the
    // selection" handler must not see it, or the new item would be deselected at once.
    if (e.timeStamp - drewAt.current < 100) {
      e.stopPropagation();
      return;
    }
    if (!TAP_TOOLS.includes(tool) || draftRef.current) return;
    if ((e.target as Element).closest('.draft')) return;
    const pt = onPage(toView(e));
    if (tool === 'text' || tool === 'date') openDraft(pt);
    else {
      placeMark(tool as 'tick' | 'cross', pt);
      // The same tap would reach the page's "tap empty space clears the selection" handler next.
      e.stopPropagation();
    }
  }

  // Enter, blur and Save can all ask for the same commit; they share one job.
  function commitDraft(): Promise<void> {
    if (!draftRef.current) return Promise.resolve();
    commitJob.current ??= runCommit();
    return commitJob.current;
  }

  async function runCommit() {
    if (pendingSnap.current) {
      await pendingSnap.current;
      // Rendered at once: Save reads the editor's state as soon as this job resolves.
      flushSync(placeDraft);
    } else placeDraft();
  }

  function placeDraft() {
    const d = draftRef.current;
    if (!d) return; // cancelled while waiting
    setDraft(null);
    if (d.editId) {
      const old = p.items.find((i) => i.id === d.editId);
      // Unchanged edits must not create an undo step.
      if (old && old.kind === 'text' && (old.text !== d.text || old.fontSize !== d.fontSize || old.color !== d.color)) {
        p.dispatch({ type: 'update', id: old.id, patch: { text: d.text, fontSize: d.fontSize, color: d.color } });
      }
    } else if (d.text.trim() !== '') {
      const item: Item = { id: newId(), page: index, kind: 'text', x: d.x, baselineY: d.baselineY, fontSize: d.fontSize, color: d.color, text: d.text };
      p.dispatch({ type: 'add', item });
      p.onSelect(item.id);
    }
    p.onColor(d.color);
    p.onTool('select');
  }

  useEffect(() => {
    if (!draft) return;
    const { finishDraft } = p;
    finishDraft.current = commitDraft;
    return () => {
      if (finishDraft.current === commitDraft) finishDraft.current = null;
    };
  });

  function cancelDraft() {
    pendingSnap.current = null;
    setDraft(null);
    p.onTool('select');
  }

  function editText(item: Item) {
    if (item.kind !== 'text') return;
    commitJob.current = null;
    setDraft({ page: index, x: item.x, baselineY: item.baselineY, fontSize: item.fontSize, color: item.color, text: item.text, editId: item.id, sizeTouched: true });
  }

  // --- creation by drag (line, box) ------------------------------------------------------------

  const drawItem = (a: Point, b: Point): Item =>
    tool === 'line'
      ? { id: newId(), page: index, kind: 'line', from: a, to: b, color: p.color }
      : { id: newId(), page: index, kind: 'rect', rect: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }, color: p.boxOutline, fill: p.fill };

  function onDrawDown(e: ReactPointerEvent) {
    if (drawRef.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = onPage(toView(e));
    drawRef.current = { pointerId: e.pointerId, from };
    setDrawing(drawItem(from, from));
  }
  function onDrawMove(e: ReactPointerEvent) {
    const d = drawRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    setDrawing(drawItem(d.from, onPage(toView(e))));
  }
  function onDrawUp(e: ReactPointerEvent) {
    const d = drawRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drawRef.current = null;
    drewAt.current = e.timeStamp;
    const item = drawItem(d.from, onPage(toView(e)));
    setDrawing(null);
    const len = item.kind === 'line' ? Math.hypot(item.to.x - item.from.x, item.to.y - item.from.y) : item.kind === 'rect' ? Math.max(item.rect.w, item.rect.h) : 0;
    if (len < MIN_DRAW) return;
    p.dispatch({ type: 'add', item });
    p.onSelect(item.id);
    p.onTool('select');
  }
  function onDrawCancel(e: ReactPointerEvent) {
    if (drawRef.current?.pointerId !== e.pointerId) return;
    drawRef.current = null;
    setDrawing(null);
  }

  // --- select, move, resize --------------------------------------------------------------------

  function startDrag(e: ReactPointerEvent, item: Item, handle?: Handle) {
    if (dragRef.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    let grab = { x: 0, y: 0 };
    if (handle) {
      const corner = handlePoint(item, handle, itemBounds(item, widthOf(item)));
      const v = toView(e);
      grab = { x: v.x - corner.x, y: v.y - corner.y };
    }
    dragRef.current = { pointerId: e.pointerId, item, handle, grab, startX: e.clientX, startY: e.clientY, moved: false, patch: {} };
    p.onSelect(item.id);
  }
  function onDragMove(e: ReactPointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < MOVE_SLOP_PX) return;
    d.moved = true;
    d.patch = d.handle
      ? resizePatch(d.item, d.handle, onPage({ x: toView(e).x - d.grab.x, y: toView(e).y - d.grab.y }), widthOf(d.item))
      : movePatch(d.item, (e.clientX - d.startX) / zoom, (e.clientY - d.startY) / zoom, size, widthOf(d.item));
    setPreview({ id: d.item.id, patch: d.patch });
  }
  function onDragUp(e: ReactPointerEvent) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setPreview(null);
    if (d.moved && Object.keys(d.patch).length) {
      p.dispatch({ type: 'update', id: d.item.id, patch: d.patch });
      lastClick.current = null; // the click that follows a drag is not half of a double-tap
    }
    suppressClick.current = d.moved;
  }
  function onDragCancel(e: ReactPointerEvent) {
    if (dragRef.current?.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setPreview(null);
  }
  const dragHandlers = { onPointerMove: onDragMove, onPointerUp: onDragUp, onPointerCancel: onDragCancel };
  const hitHandlers = (item: Item) => ({
    ...dragHandlers,
    onPointerDown: (e: ReactPointerEvent) => startDrag(e, item),
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      if (suppressClick.current) {
        suppressClick.current = false;
        return;
      }
      // Our own double-tap: dblclick is unreliable for touch across browsers.
      const now = e.timeStamp;
      const last = lastClick.current;
      if (item.kind === 'text' && last && last.id === item.id && now - last.t < DOUBLE_TAP_MS) {
        lastClick.current = null;
        editText(item);
      } else lastClick.current = { id: item.id, t: now };
    },
  });

  // --- render ----------------------------------------------------------------------------------

  const selecting = tool === 'select';
  const creating = tool !== 'select';
  const drawingTool = tool === 'line' || tool === 'rect';
  const freehand = tool === 'pen' || tool === 'marker' || tool === 'eraser';
  // Markers sit beneath everything else, like a highlighter, on screen and in the export.
  const ordered = markersFirst(p.items);
  const liveMarker = live?.kind === 'stroke' && live.tool === 'marker';
  const minHit = coarse() ? 44 : 20;
  const handleSize = coarse() ? HANDLE_TOUCH : HANDLE_MOUSE;
  // Grab area in screen px: at least a finger wide, centred on the item. A line is a rotated strip
  // along its length, because its bounding box is mostly empty.
  const hitStyle = (it: Item): CSSProperties => {
    if (it.kind === 'line') {
      const dx = (it.to.x - it.from.x) * zoom;
      const dy = (it.to.y - it.from.y) * zoom;
      const len = Math.hypot(dx, dy);
      return {
        left: it.from.x * zoom, top: it.from.y * zoom - minHit / 2, width: len, height: minHit,
        transformOrigin: `0 ${minHit / 2}px`, transform: `rotate(${Math.atan2(dy, dx)}rad)`,
      };
    }
    const b = itemBounds(it, widthOf(it));
    const w = Math.max(b.w * zoom, minHit);
    const h = Math.max(b.h * zoom, minHit);
    return { left: (b.x + b.w / 2) * zoom - w / 2, top: (b.y + b.h / 2) * zoom - h / 2, width: w, height: h };
  };

  const selected = p.items.find((i) => i.id === selectedId);
  const sel = selected && selecting ? shown(selected) : null;
  const selBounds = sel ? itemBounds(sel, widthOf(sel)) : null;
  const editing = draft?.editId;
  // A stroke's bounds are its centre line; the outline must enclose the ink, and a straight line has no height.
  const outlinePad = sel?.kind === 'stroke' ? sel.width / 2 + 2 : 0;

  return (
    <div
      ref={rootRef}
      className="item-layer"
      style={{ pointerEvents: creating ? 'auto' : 'none', touchAction: drawingTool || freehand ? 'none' : 'pan-x pan-y', cursor: creating ? 'crosshair' : undefined }}
      onClick={onRootClick}
      onPointerDown={drawingTool ? onDrawDown : undefined}
      onPointerMove={drawingTool ? onDrawMove : undefined}
      onPointerUp={drawingTool ? onDrawUp : undefined}
      onPointerCancel={drawingTool ? onDrawCancel : undefined}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${size.w} ${size.h}`}
        width={size.w * zoom}
        height={size.h * zoom}
        style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}
      >
        {live && liveMarker && <ItemView item={live} selected={false} />}
        {ordered.map((it) => (
          <ItemView key={it.id} item={shown(it)} selected={it.id === selectedId} hidden={it.id === editing} erasing={erasing?.has(it.id)} />
        ))}
        {live && !liveMarker && <ItemView item={live} selected={false} />}
        {drawing && <ItemView item={drawing} selected={false} />}
      </svg>

      {selecting &&
        ordered.map((it) => {
          if (it.id === editing) return null;
          const shownItem = shown(it);
          if (shownItem.kind === 'stroke') {
            return <StrokeHit key={it.id} className="hit" data-hit={it.id} item={shownItem} zoom={zoom} minHit={minHit} {...hitHandlers(it)} />;
          }
          return <div key={it.id} className="hit" data-hit={it.id} style={hitStyle(shownItem)} {...hitHandlers(it)} />;
        })}

      {sel && selBounds && !editing && (
        <>
          {sel.kind !== 'line' && (
            <div
              className="sel-outline"
              style={{
                left: (selBounds.x - outlinePad) * zoom, top: (selBounds.y - outlinePad) * zoom,
                width: (selBounds.w + 2 * outlinePad) * zoom, height: (selBounds.h + 2 * outlinePad) * zoom,
              }}
            />
          )}
          {handlesFor(sel).map((h) => {
            const pt = handlePoint(sel, h, selBounds);
            const out = handleOffset(h, selBounds.w * zoom, selBounds.h * zoom, handleSize);
            return (
              <div
                key={h}
                className="handle"
                data-handle={h}
                style={{ left: pt.x * zoom + out.x, top: pt.y * zoom + out.y }}
                {...dragHandlers}
                onPointerDown={(e) => startDrag(e, selected!, h)}
              />
            );
          })}
        </>
      )}

      {freehand && (
        <DrawLayer
          page={index}
          zoom={zoom}
          size={size}
          tool={tool as 'pen' | 'marker' | 'eraser'}
          pen={p.pen}
          marker={p.marker}
          items={p.items}
          dispatch={p.dispatch}
          cancelEpoch={p.cancelEpoch}
          onLive={setLive}
          onErasing={onErasing}
        />
      )}

      {draft && (
        <TextDraft
          draft={draft}
          zoom={zoom}
          pageWidth={size.w}
          onChange={(patch) => setDraft({ ...draftRef.current!, ...patch })}
          onCommit={commitDraft}
          onCancel={cancelDraft}
        />
      )}
    </div>
  );
}
