import type { SavedSignature } from './store';

// Turns a saved signature into a JPG or PNG file, entirely in this browser: nothing is uploaded.

export type ImageFormat = 'jpg' | 'png';

export const EXPORT_WIDTH = 1200;
const JPEG_QUALITY = 0.92;
const FALLBACK_NAME = 'Signature';
const MAX_NAME = 100;

export function exportSize(box: { w: number; h: number }, width = EXPORT_WIDTH): { w: number; h: number } {
  return { w: width, h: Math.max(1, Math.round((box.h / box.w) * width)) };
}

export const signatureBox = (s: SavedSignature) => (s.kind === 'ink' ? s.ink.box : { w: s.w, h: s.h });

// Characters Windows, macOS or Android refuse in a file name, plus control characters.
const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f\u007f]+/g;
// Device names Windows will not save a file under, whatever the extension.
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

export function imageFileName(name: string, format: ImageFormat): string {
  let base = name.replace(ILLEGAL, ' ').replace(/\s+/g, ' ');
  // A leading dot hides the file on phones and Macs; Windows drops trailing dots and spaces.
  base = base.replace(/^[.\s]+|[.\s]+$/g, '').slice(0, MAX_NAME).trim();
  if (!base || RESERVED.test(base)) base = FALLBACK_NAME;
  return `${base}.${format}`;
}

// The canvas calls painting needs; a narrow type so the recipe can be unit-tested without a canvas.
export interface PaintTarget {
  fillStyle: string | CanvasGradient | CanvasPattern;
  imageSmoothingQuality: ImageSmoothingQuality;
  fillRect(x: number, y: number, w: number, h: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  fill(path: Path2D): void;
  drawImage(image: CanvasImageSource, x: number, y: number, w: number, h: number): void;
}

interface PaintSources {
  // Path2D in the browser; injected so tests can run in Node.
  path: (d: string) => Path2D | string;
  // The decoded PNG of an uploaded signature.
  image?: CanvasImageSource;
}

export function paintSignature(ctx: PaintTarget, sig: SavedSignature, format: ImageFormat, size: { w: number; h: number }, src: PaintSources): void {
  // JPG has no transparency: flatten on white, or the background would come out black.
  if (format === 'jpg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size.w, size.h);
  }
  if (sig.kind === 'ink') {
    // Drawn from the saved outline paths, not a screenshot of the thumbnail, so it stays sharp at any size.
    // The outlines are filled shapes (not centre lines), so a fill is the whole stroke.
    ctx.setTransform(size.w / sig.ink.box.w, 0, 0, size.h / sig.ink.box.h, 0, 0);
    ctx.fillStyle = '#000000';
    for (const d of sig.ink.paths) ctx.fill(src.path(d) as Path2D);
    return;
  }
  if (!src.image) throw new Error('uploaded signature needs its decoded image');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src.image, 0, 0, size.w, size.h);
}

async function decodePng(png: Uint8Array): Promise<HTMLImageElement> {
  // A blob: URL keeps to the CSP (img-src allows blob:) and never leaves the browser.
  const url = URL.createObjectURL(new Blob([new Uint8Array(png)], { type: 'image/png' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function renderSignatureImage(sig: SavedSignature, format: ImageFormat): Promise<File> {
  const size = exportSize(signatureBox(sig));
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d canvas');
  const image = sig.kind === 'image' ? await decodePng(sig.png) : undefined;
  paintSignature(ctx, sig, format, size, { path: (d) => new Path2D(d), image });
  const type = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, JPEG_QUALITY));
  if (!blob) throw new Error('canvas could not be encoded');
  return new File([blob], imageFileName(sig.name, format), { type });
}
