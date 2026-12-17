import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { OpenResult } from '../pdf/open';
import { viewSize } from '../pdf/coords';
import { PageView } from './PageView';
import { usePinchZoom } from './usePinchZoom';

type Opened = Extract<OpenResult, { ok: true }>;

const MIN_ABS = 0.5;
const MAX_ABS = 4;
const STEP = 1.25;
const GUTTER = 16;
const PAD_TOP = 12;

interface Props {
  open: Opened;
  fileName: string;
  onClose: () => void;
}

export function Editor({ open, fileName, onClose }: Props) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  // Zoom is a factor on fit-width (1 = fit, the default), so every page scales by the
  // same ratio and zooming never changes how the pages relate to each other.
  const [factor, setFactor] = useState(1);
  // Scroll fix-up to apply after the next layout so a pinch keeps its midpoint still.
  // cx/cy are the content point under the anchor in fit-relative units (scroll position / factor), so
  // the target is recomputed from scratch each step: a step clamped by a not-yet-tall-enough page
  // would otherwise lose its scroll for good.
  const anchor = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const pinchContent = useRef<{ cx: number; cy: number } | null>(null);
  const pinching = useRef(false);

  const setScrollerEl = useCallback((el: HTMLDivElement | null) => {
    scrollerRef.current = el;
    setScroller(el);
  }, []);

  useLayoutEffect(() => {
    if (!scroller) return;
    const measure = () => setWidth(Math.floor(scroller.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(scroller);
    return () => ro.disconnect();
  }, [scroller]);

  const fitFor = (i: number) => Math.max(0.1, (width - GUTTER * 2) / viewSize(open.pages[i]).w);
  const zoomFor = (i: number) => factor * fitFor(i);
  const current = zoomFor(0);

  // Page 1's absolute zoom stays within 0.5-4, but fit itself is always reachable
  // (a big page's fit can be below 0.5), so +/- never jumps away from fit.
  const fit1 = fitFor(0);
  const minF = Math.min(1, MIN_ABS / fit1);
  const maxF = Math.max(1, MAX_ABS / fit1);

  const zoomTo = (next: number, at?: { x: number; y: number }) => {
    const f = Math.min(maxF, Math.max(minF, next));
    const el = scrollerRef.current;
    if (el && f !== factor) {
      const x = at?.x ?? el.clientWidth / 2;
      const y = at?.y ?? el.clientHeight / 2;
      let c = pinching.current ? pinchContent.current : null;
      if (!c) {
        c = { cx: (el.scrollLeft + x - GUTTER) / factor, cy: (el.scrollTop + y - PAD_TOP) / factor };
        if (pinching.current) pinchContent.current = c;
      }
      anchor.current = { x, y, cx: c.cx, cy: c.cy };
    }
    setFactor(f);
  };

  useLayoutEffect(() => {
    const a = anchor.current;
    const el = scrollerRef.current;
    if (!a || !el) return;
    anchor.current = null;
    // The gutter and top padding don't scale, so only the content beyond them does. Page gaps
    // are ignored: a few px of drift per page above the pinch point.
    el.scrollLeft = a.cx * factor + GUTTER - a.x;
    el.scrollTop = a.cy * factor + PAD_TOP - a.y;
  }, [factor]);

  usePinchZoom(scrollerRef, {
    getZoom: () => factor,
    onZoom: zoomTo,
    onPinchStart: () => {
      pinching.current = true;
      pinchContent.current = null;
    },
    onPinchEnd: () => {
      pinching.current = false;
      pinchContent.current = null;
    },
  });

  return (
    <div className="editor">
      <header className="topbar">
        <span className="file-name" title={fileName}>{fileName}</span>
        <button type="button" aria-label="Zoom out" onClick={() => zoomTo(factor / STEP)} disabled={factor <= minF + 1e-6}>−</button>
        <span className="zoom-pct" aria-live="polite">{Math.round(current * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => zoomTo(factor * STEP)} disabled={factor >= maxF - 1e-6}>+</button>
        <button type="button" onClick={onClose}>Close</button>
      </header>
      <div className="scroller" ref={setScrollerEl}>
        <div className="pages">
          {width > 0 &&
            open.pages.map((geom, i) => (
              <PageView key={i} index={i} zoom={zoomFor(i)} geom={geom} doc={open.doc} root={scroller} />
            ))}
        </div>
      </div>
    </div>
  );
}
