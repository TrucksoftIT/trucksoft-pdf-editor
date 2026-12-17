import { useEffect, useRef, type RefObject } from 'react';

interface PinchHandlers {
  // Current zoom factor, read when a pinch starts.
  getZoom: () => number;
  // anchor is the pinch midpoint relative to the scroller's visible box.
  onZoom: (zoom: number, anchor: { x: number; y: number }) => void;
  // Lets a drawing layer abandon a stroke that began before the second finger landed.
  onPinchStart?: () => void;
  onPinchEnd?: () => void;
}

// Touch events, not pointer events: with `touch-action: pan-x pan-y` the browser
// claims a moving gesture for native scrolling and fires pointercancel, so
// pointer events never deliver a two-finger move. Non-passive touchmove +
// preventDefault is what stops the native scroll once a second finger is down. That also means two
// fingers no longer scroll by themselves (in a drawing mode the layer's `touch-action: none`
// never allowed it), so the midpoint's movement is applied to the scroller here.
export function usePinchZoom(ref: RefObject<HTMLElement | null>, handlers: PinchHandlers) {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { dist: number; zoom: number; mid: { x: number; y: number } } | null = null;

    const measure = (e: TouchEvent) => {
      const a = e.touches[0];
      const b = e.touches[1];
      const r = el.getBoundingClientRect();
      return {
        dist: Math.max(Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), 1),
        mid: { x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top },
      };
    };
    const begin = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const m = measure(e);
      start = { dist: m.dist, zoom: latest.current.getZoom(), mid: m.mid };
      latest.current.onPinchStart?.();
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !start) return;
      e.preventDefault();
      const m = measure(e);
      // Pan first: a zoom that follows re-anchors the scroll to the midpoint itself, so the two agree,
      // and a pure pan (distance unchanged) still moves.
      // Only when the move is cancelable: if a one-finger native scroll was already under way, the
      // browser keeps scrolling and ignores preventDefault, so panning here too would double the speed.
      if (e.cancelable) {
        el.scrollLeft -= m.mid.x - start.mid.x;
        el.scrollTop -= m.mid.y - start.mid.y;
      }
      start.mid = m.mid;
      latest.current.onZoom(start.zoom * (m.dist / start.dist), m.mid);
    };
    const end = (e: TouchEvent) => {
      if (start && e.touches.length < 2) {
        start = null;
        latest.current.onPinchEnd?.();
      }
    };

    // A trackpad pinch reaches the page as wheel events with ctrlKey set (as does Ctrl + mouse wheel).
    // Left alone the browser zooms the whole page, toolbar included; zoom the document instead.
    // Non-passive, or preventDefault is ignored.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : 1); // Firefox reports lines
      // A mouse notch (~100 px) is one 1.25x step; a trackpad's many small deltas zoom smoothly.
      const scale = Math.exp(-Math.max(-50, Math.min(50, px)) * 0.0045);
      const r = el.getBoundingClientRect();
      latest.current.onZoom(latest.current.getZoom() * scale, { x: e.clientX - r.left, y: e.clientY - r.top });
    };

    el.addEventListener('touchstart', begin, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('touchstart', begin);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [ref]);
}
