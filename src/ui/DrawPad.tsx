import { useCallback, useEffect, useRef, useState } from 'react';
import type { InkData, StrokePoint } from '../model/types';
import { signatureOutline, strokesToInk } from '../signatures/ink';

interface Props {
  onSave: (ink: InkData) => void;
}

function paint(canvas: HTMLCanvasElement, strokes: StrokePoint[][], cssW: number, cssH: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  // Light "sign here" baseline, drawn on the canvas only: it never reaches the saved ink.
  ctx.strokeStyle = '#c9ced8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(16, cssH * 0.72);
  ctx.lineTo(cssW - 16, cssH * 0.72);
  ctx.stroke();
  ctx.fillStyle = '#111';
  for (const s of strokes) {
    const o = signatureOutline(s);
    if (o.length === 0) continue;
    // Same outline algorithm as the saved ink, so what you see is what gets stored.
    ctx.beginPath();
    ctx.moveTo(o[0][0], o[0][1]);
    for (let i = 0; i < o.length; i++) {
      const [x0, y0] = o[i];
      const [x1, y1] = o[(i + 1) % o.length];
      ctx.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    }
    ctx.closePath();
    ctx.fill();
  }
}

export function DrawPad({ onSave }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<StrokePoint[][]>([]);
  const activeId = useRef<number | null>(null);
  const [size, setSize] = useState({ w: 320, h: 160 });
  const [empty, setEmpty] = useState(true);

  const redraw = useCallback(() => {
    if (canvas.current) paint(canvas.current, strokes.current, size.w, size.h);
  }, [size]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const w = Math.max(1, Math.floor(el.clientWidth));
      setSize({ w, h: Math.max(160, Math.round(w * 0.4)) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    redraw();
  }, [size, redraw]);

  // iOS Safari can still scroll or rubber-band on touchmove despite touch-action, and React's
  // onTouchMove is passive, so this needs a native non-passive listener.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const stop = (e: TouchEvent) => e.preventDefault();
    c.addEventListener('touchmove', stop, { passive: false });
    return () => c.removeEventListener('touchmove', stop);
  }, []);

  const toPoint = (e: PointerEvent | React.PointerEvent): StrokePoint => {
    const r = canvas.current!.getBoundingClientRect();
    // Only a real pen reports meaningful pressure; mouse/touch report 0 or a constant.
    const pressure = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    return { x: e.clientX - r.left, y: e.clientY - r.top, pressure };
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeId.current !== null) return; // a second finger or palm must not start another stroke
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activeId.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    strokes.current.push([toPoint(e)]);
    setEmpty(false);
    redraw();
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerId !== activeId.current) return;
    const cur = strokes.current[strokes.current.length - 1];
    // Coalesced events recover the samples the browser merged between frames: smoother fast curves.
    const evs = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e.nativeEvent]) cur.push(toPoint(ev));
    redraw();
  };

  const onEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerId !== activeId.current) return;
    activeId.current = null;
    redraw();
  };

  const clear = () => {
    strokes.current = [];
    activeId.current = null;
    setEmpty(true);
    redraw();
  };

  return (
    <div className="drawpad" ref={wrap}>
      <canvas
        ref={canvas}
        className="drawpad-canvas"
        aria-label="Signature drawing area"
        style={{ width: size.w, height: size.h, touchAction: 'none', overscrollBehavior: 'contain' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
      />
      <div className="drawpad-actions">
        <button type="button" onClick={clear} disabled={empty}>
          Clear
        </button>
        <button type="button" className="primary" onClick={() => onSave(strokesToInk(strokes.current))} disabled={empty}>
          Save
        </button>
      </div>
    </div>
  );
}
