import { useEffect, useRef, type Dispatch, type PointerEvent as ReactPointerEvent } from 'react';
import type { Action } from '../model/history';
import type { Item, Point, StrokePoint } from '../model/types';
import { ERASER_RADIUS, strokesHitByPath } from '../draw/strokes';
import { newId } from '../lib/id';
import type { MarkerStyle, PenStyle } from './drawStyle';

interface Props {
  page: number;
  zoom: number;
  size: { w: number; h: number };
  tool: 'pen' | 'marker' | 'eraser';
  pen: PenStyle;
  marker: MarkerStyle;
  items: Item[]; // this page's items
  dispatch: Dispatch<Action>;
  // Bumped when a two-finger gesture starts: a stroke in progress is dropped without a history entry.
  cancelEpoch: number;
  onLive: (item: Item | null) => void; // the stroke being drawn, rendered by the item layer
  onErasing: (ids: string[] | null) => void; // strokes the eraser would remove, previewed faded
}

type Active = {
  pointerId: number;
  type: string; // pointerType
  tool: Props['tool'];
  pen: PenStyle;
  marker: MarkerStyle;
  points: StrokePoint[];
  last: Point;
  hits: Set<string>;
};

const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function DrawLayer(p: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const active = useRef<Active | null>(null);
  // Handlers read the latest props through this, so a long stroke is not tied to a stale zoom or item list.
  const latest = useRef(p);
  latest.current = p;

  const drop = () => {
    if (!active.current) return;
    active.current = null;
    latest.current.onLive(null);
    latest.current.onErasing(null);
  };
  useEffect(drop, [p.cancelEpoch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => drop, []);

  // Points are view points, clamped to the page: a stroke belongs to the page it started on, and
  // pointer capture keeps delivering events when the finger leaves it.
  const toView = (e: { clientX: number; clientY: number }, r: DOMRect): Point => ({
    x: clamp((e.clientX - r.left) / p.zoom, 0, p.size.w),
    y: clamp((e.clientY - r.top) / p.zoom, 0, p.size.h),
  });
  const radius = () => Math.max(ERASER_RADIUS, (coarse() ? 10 : 0) / p.zoom); // a fingertip is wider than 6 pt

  function strokeItem(a: Active): Item {
    const base = { id: newId(), page: p.page, kind: 'stroke' as const, points: a.points };
    return a.tool === 'marker'
      ? { ...base, tool: 'marker', width: a.marker.width, color: a.marker.color }
      : { ...base, tool: 'pen', width: a.pen.width, color: a.pen.color };
  }

  function publish(a: Active) {
    if (a.tool === 'eraser') p.onErasing([...a.hits]);
    else p.onLive(strokeItem(a));
  }

  function onDown(e: ReactPointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const cur = active.current;
    if (cur) {
      if (cur.pointerId === e.pointerId) return;
      // A stylus beats a resting palm or finger; any other extra pointer is ignored, except a
      // second finger, which means the user is panning or pinching, not drawing.
      if (e.pointerType === 'pen' && cur.type !== 'pen') drop();
      else {
        if (e.pointerType === 'touch' && cur.type === 'touch') drop();
        return;
      }
    } else if (e.pointerType === 'touch' && !e.isPrimary) return; // the first finger is not ours: a gesture is under way
    const r = ref.current!.getBoundingClientRect();
    const pt = toView(e, r);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or already-released pointers cannot be captured; drawing still works while over the layer.
    }
    const a: Active = {
      pointerId: e.pointerId, type: e.pointerType, tool: p.tool, pen: p.pen, marker: p.marker,
      points: [{ ...pt, pressure: e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5 }],
      last: pt, hits: new Set(),
    };
    if (a.tool === 'eraser') for (const id of strokesHitByPath(p.items, p.page, [pt], radius())) a.hits.add(id);
    active.current = a;
    publish(a);
  }

  function extend(a: Active, e: ReactPointerEvent) {
    const r = ref.current!.getBoundingClientRect();
    const native = e.nativeEvent;
    // Coalesced events keep the curve smooth when the browser delivers fewer moves than the digitiser sampled.
    const evs = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    let changed = false;
    for (const ev of evs.length ? evs : [native]) {
      const pt = toView(ev, r);
      if (pt.x === a.last.x && pt.y === a.last.y) continue;
      if (a.tool === 'eraser') {
        for (const id of strokesHitByPath(latest.current.items, p.page, [a.last, pt], radius())) a.hits.add(id);
      } else {
        a.points.push({ ...pt, pressure: a.type === 'pen' && ev.pressure > 0 ? ev.pressure : 0.5 });
      }
      a.last = pt;
      changed = true;
    }
    return changed;
  }

  function onMove(e: ReactPointerEvent) {
    const a = active.current;
    if (!a || a.pointerId !== e.pointerId) return;
    const before = a.hits.size;
    if (extend(a, e) && (a.tool !== 'eraser' || a.hits.size !== before)) {
      // Fresh array each time: the item layer re-renders only when it sees a new item.
      a.points = a.tool === 'eraser' ? a.points : [...a.points];
      publish(a);
    }
  }

  function onUp(e: ReactPointerEvent) {
    const a = active.current;
    if (!a || a.pointerId !== e.pointerId) return;
    extend(a, e);
    active.current = null;
    p.onLive(null);
    p.onErasing(null);
    if (a.tool === 'eraser') {
      // One removeMany: the whole gesture is a single undo step, and nothing hit means no history entry.
      if (a.hits.size) p.dispatch({ type: 'removeMany', ids: [...a.hits] });
    } else {
      p.dispatch({ type: 'add', item: strokeItem(a) });
    }
  }

  function onCancel(e: ReactPointerEvent) {
    if (active.current?.pointerId === e.pointerId) drop();
  }

  return (
    <div
      ref={ref}
      className="draw-layer"
      data-draw-tool={p.tool}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
    />
  );
}
