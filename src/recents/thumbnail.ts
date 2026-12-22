import type { PDFDocumentProxy } from 'pdfjs-dist';

const THUMB_WIDTH = 240;
// A very long page (a till receipt) would otherwise make a huge, mostly empty image.
const MAX_HEIGHT = THUMB_WIDTH * 2;

// Page 1 as a small JPEG for its Recent tile, drawn from the document the editor already has open.
export async function renderThumb(doc: PDFDocumentProxy): Promise<Blob | null> {
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(THUMB_WIDTH / base.width, MAX_HEIGHT / base.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // JPEG has no transparency: paint the paper white first, as a viewer would.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
}
