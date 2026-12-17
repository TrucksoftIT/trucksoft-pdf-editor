import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { PageGeom } from '../model/types';
import { viewSize } from '../pdf/coords';

interface Props {
  index: number;
  zoom: number;
  geom: PageGeom;
  doc: PDFDocumentProxy;
  // The scrolling element; "near" is measured against it, not the window.
  root: Element | null;
  // Rendered inside the overlay, which is viewSize x zoom px: place items at view points x zoom.
  children?: ReactNode;
}

// iOS Safari refuses canvases past ~16.7 MP and fails silently above 4096 px per side in practice.
const MAX_SIDE = 4096;
// Zooming (pinch especially) fires many times a second; wait until it settles before re-rendering.
const SETTLE_MS = 120;

export function PageView({ index, zoom, geom, doc, root, children }: Props) {
  const { w, h } = viewSize(geom);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);
  // Whether pdf.js holds caches for this page that are worth releasing when it scrolls away.
  const rendered = useRef(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !root) return;
    // One screen of margin above and below, so scrolling rarely shows a blank page. A fast scroll can
    // deliver several entries at once; the last one is the current state.
    const io = new IntersectionObserver((entries) => setNear(entries[entries.length - 1].isIntersecting), { root, rootMargin: '100% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!near) {
      // Shrinking the backing store is what actually frees the memory.
      canvas.width = 0;
      canvas.height = 0;
      // pdf.js keeps the page's operator list, fonts and images after rendering; on a long document
      // those add up on a phone. cleanup() drops them (it refuses, harmlessly, mid-render).
      if (rendered.current) {
        rendered.current = false;
        doc.getPage(index + 1).then((page) => page.cleanup()).catch((e) => console.error('Releasing a page failed', e));
      }
      return;
    }
    let cancelled = false;
    let task: RenderTask | null = null;
    const timer = setTimeout(async () => {
      try {
        const page = await doc.getPage(index + 1);
        if (cancelled) return;
        const dpr = window.devicePixelRatio || 1;
        const scale = Math.min(zoom * dpr, MAX_SIDE / w, MAX_SIDE / h);
        const viewport = page.getViewport({ scale });
        // Draw offscreen then swap, so a re-render at a new zoom never flashes blank.
        const buf = document.createElement('canvas');
        buf.width = Math.floor(viewport.width);
        buf.height = Math.floor(viewport.height);
        try {
          const ctx = buf.getContext('2d');
          if (!ctx) throw new Error('no 2d context for the page buffer');
          rendered.current = true;
          task = page.render({ canvasContext: ctx, viewport });
          await task.promise;
          if (cancelled) return;
          const out = canvas.getContext('2d');
          if (!out) throw new Error('no 2d context for the page canvas');
          canvas.width = buf.width;
          canvas.height = buf.height;
          out.drawImage(buf, 0, 0);
          setFailed(false);
        } finally {
          // The offscreen copy is as big as the page bitmap; on iOS it stays allocated until resized.
          buf.width = 0;
          buf.height = 0;
        }
      } catch (e) {
        // A cancelled render rejects; that is how we abandon stale zooms. Anything else shows on the
        // page instead of escaping this timer as an unhandled rejection.
        if (cancelled || (e as { name?: string }).name === 'RenderingCancelledException') return;
        console.error(`Rendering page ${index + 1} failed`, e);
        setFailed(true);
      }
    }, SETTLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [near, zoom, doc, index, w, h]);

  const width = w * zoom;
  const height = h * zoom;
  return (
    <div ref={wrapRef} className="page" style={{ width, height }}>
      {/* CSS-sized so the previous bitmap stretches while a new zoom is rendering. */}
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
      {failed && <p className="page-error" role="alert">This page couldn't be shown</p>}
      <div className="overlay" data-page={index} style={{ width, height }}>
        {children}
      </div>
    </div>
  );
}
