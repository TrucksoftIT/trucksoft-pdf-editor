import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { OpenResult } from '../pdf/open';
import { viewSize } from '../pdf/coords';
import { PageView } from './PageView';
import { usePinchZoom } from './usePinchZoom';

type Opened = Extract<OpenResult, { ok: true }>;

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const STEP = 1.25;
const GUTTER = 16;

const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

interface Props {
  open: Opened;
  fileName: string;
  onClose: () => void;
}

export function Editor({ open, fileName, onClose }: Props) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  // null = fit width: every page is scaled to the screen so nothing scrolls sideways.
  const [zoom, setZoom] = useState<number | null>(null);
  // Scroll fix-up to apply after the next layout so a pinch keeps its midpoint still.
  const anchor = useRef<{ x: number; y: number; ratio: number } | null>(null);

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
  const zoomFor = (i: number) => zoom ?? fitFor(i);
  const current = zoomFor(0);

  const zoomTo = useCallback(
    (next: number, at?: { x: number; y: number }) => {
      const z = clamp(next);
      const el = scrollerRef.current;
      if (el) {
        const base = zoom ?? fitFor(0);
        anchor.current = { x: at?.x ?? el.clientWidth / 2, y: at?.y ?? el.clientHeight / 2, ratio: z / base };
      }
      setZoom(z);
    },
    // fitFor reads width/pages, which are what can change the base.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zoom, width, open],
  );

  useLayoutEffect(() => {
    const a = anchor.current;
    const el = scrollerRef.current;
    if (!a || !el) return;
    anchor.current = null;
    // Gutters and gaps don't scale, so this is exact for the page and off by a few px at most elsewhere.
    el.scrollLeft = (el.scrollLeft + a.x) * a.ratio - a.x;
    el.scrollTop = (el.scrollTop + a.y) * a.ratio - a.y;
  }, [zoom]);

  usePinchZoom(scrollerRef, () => zoom ?? fitFor(0), zoomTo);

  return (
    <div className="editor">
      <header className="topbar">
        <span className="file-name" title={fileName}>{fileName}</span>
        <button type="button" aria-label="Zoom out" onClick={() => zoomTo(current / STEP)} disabled={current <= MIN_ZOOM}>−</button>
        <span className="zoom-pct" aria-live="polite">{Math.round(current * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => zoomTo(current * STEP)} disabled={current >= MAX_ZOOM}>+</button>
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
