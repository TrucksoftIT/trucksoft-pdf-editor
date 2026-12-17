import type { PDFPageProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import type { Point } from '../model/types';
import { Util } from './pdfjs';

// View points: top-left origin, page /Rotate and CropBox offset already applied.
export type TextLine = { x0: number; x1: number; baselineY: number; fontSize: number };

export const SNAP = { above: 1.0, below: 0.5, maxGap: 250, minFont: 8, maxFont: 24 };

export async function getTextLines(page: PDFPageProxy): Promise<TextLine[]> {
  // The scale-1 viewport transform already carries rotation and the CropBox offset, which is what
  // makes text on a /Rotate 90 page come back horizontal in view space.
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const items: TextLine[] = [];
  for (const it of content.items) {
    if (!('str' in it)) continue;
    const t = it as TextItem;
    if (t.str.trim() === '') continue;
    const m = Util.transform(viewport.transform, t.transform);
    const fontSize = Math.hypot(m[2], m[3]);
    // Skip text that is not horizontal in view space (e.g. sideways labels): a form value
    // can't sensibly be placed beside it.
    if (fontSize === 0 || Math.abs(m[1]) > 0.1 * fontSize) continue;
    items.push({ x0: m[4], x1: m[4] + t.width, baselineY: m[5], fontSize });
  }

  // Merge fragments of one visual line ("Full" + " name:") into a single line.
  items.sort((a, b) => a.baselineY - b.baselineY || a.x0 - b.x0);
  const lines: TextLine[] = [];
  for (const it of items) {
    const prev = lines.find(
      (l) =>
        Math.abs(l.baselineY - it.baselineY) < 0.3 * Math.max(l.fontSize, it.fontSize) &&
        it.x0 - l.x1 < l.fontSize &&
        it.x0 >= l.x0 - l.fontSize,
    );
    if (prev) {
      prev.x0 = Math.min(prev.x0, it.x0);
      prev.x1 = Math.max(prev.x1, it.x1);
      prev.fontSize = Math.max(prev.fontSize, it.fontSize);
    } else {
      lines.push({ ...it });
    }
  }
  return lines;
}

export function findSnapTarget(lines: TextLine[], click: Point): { baselineY: number; fontSize: number } | null {
  let best: TextLine | null = null;
  let bestGap = Infinity;
  for (const l of lines) {
    if (click.y < l.baselineY - SNAP.above * l.fontSize || click.y > l.baselineY + SNAP.below * l.fontSize) continue;
    if (click.x < l.x1 - 2 || click.x > l.x1 + SNAP.maxGap) continue;
    const gap = click.x - l.x1;
    if (gap < bestGap) {
      best = l;
      bestGap = gap;
    }
  }
  if (!best) return null;
  return { baselineY: best.baselineY, fontSize: Math.min(SNAP.maxFont, Math.max(SNAP.minFont, best.fontSize)) };
}
