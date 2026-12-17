import { useEffect, useRef, type RefObject } from 'react';

// The scroller sets `touch-action: pan-x pan-y`, so the browser keeps one-finger
// scrolling but never claims a two-finger pinch for page zoom; we receive both
// pointers and compute the zoom ourselves. (Safari ignores touch-action for
// pinch, which is why the gesturestart default is also cancelled below.)
export function usePinchZoom(
  ref: RefObject<HTMLElement | null>,
  getZoom: () => number,
  onZoom: (zoom: number, anchor: { x: number; y: number }) => void,
) {
  const latest = useRef({ getZoom, onZoom });
  latest.current = { getZoom, onZoom };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let start: { dist: number; zoom: number } | null = null;

    const dist = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const mid = () => {
      const [a, b] = [...pointers.values()];
      const r = el.getBoundingClientRect();
      // Relative to the scroller's visible box, which is what the caller needs to keep the midpoint fixed.
      return { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
    };

    const down = (e: PointerEvent) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) start = { dist: Math.max(dist(), 1), zoom: latest.current.getZoom() };
    };
    const move = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && start) {
        latest.current.onZoom(start.zoom * (dist() / start.dist), mid());
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) start = null;
    };
    const noGesture = (e: Event) => e.preventDefault();

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('gesturestart', noGesture);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('gesturestart', noGesture);
    };
  }, [ref]);
}
