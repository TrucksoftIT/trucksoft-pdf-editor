// Photo of a signature on paper -> transparent PNG-ready pixels cropped to the ink.
// Works on a plain ImageData-shaped object so it can be unit-tested in Node (no canvas there).

export const MAX_SIG_WIDTH = 1200;
export const MAX_INPUT_SIDE = 2000;
const PAD = 8;

type Pixels = { width: number; height: number; data: Uint8ClampedArray };

function lum(d: Uint8ClampedArray, i: number): number {
  return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
}

function make(width: number, height: number, data: Uint8ClampedArray): ImageData {
  // Node has no ImageData; a plain object of the same shape is structurally compatible.
  if (typeof ImageData !== 'undefined') return new ImageData(data, width, height);
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

function cropToInk(img: Pixels): ImageData {
  const { width: w, height: h, data } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  // Nothing survived (blank page): return a 1px transparent image rather than a zero-size one.
  if (x1 < 0) return make(1, 1, new Uint8ClampedArray(4));
  const ow = x1 - x0 + 1 + PAD * 2;
  const oh = y1 - y0 + 1 + PAD * 2;
  const out = new Uint8ClampedArray(ow * oh * 4);
  for (let y = y0; y <= y1; y++) {
    const s = (y * w + x0) * 4;
    out.set(data.subarray(s, s + (x1 - x0 + 1) * 4), ((y - y0 + PAD) * ow + PAD) * 4);
  }
  return make(ow, oh, out);
}

export function cleanupSignature(src: Pixels, strength: number): ImageData {
  const { width: w, height: h } = src;
  const n = w * h;
  let translucent = 0;
  for (let i = 0; i < n; i++) if (src.data[i * 4 + 3] < 255) translucent++;
  if (translucent > n * 0.01) return cropToInk(src); // already has a background cut-out

  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.min(255, Math.round(lum(src.data, i * 4)))]++;
  let acc = 0, paper = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= n * 0.9) { paper = v; break; }
  }

  const threshold = paper * (0.92 - 0.25 * strength);
  const range = 0.25 * threshold;
  const out = new Uint8ClampedArray(src.data);
  for (let i = 0; i < n; i++) {
    const l = lum(src.data, i * 4);
    out[i * 4 + 3] = l >= threshold ? 0 : range <= 0 ? 255 : Math.min(255, (255 * (threshold - l)) / range);
  }
  return cropToInk({ width: w, height: h, data: out });
}

// Browser only. Downscaling before reading pixels keeps a 12 MP photo from freezing a phone.
export async function imageFileToSignature(
  file: Blob,
  strength: number,
): Promise<{ png: Uint8Array; w: number; h: number }> {
  // 'from-image' applies EXIF orientation so sideways phone photos come out upright.
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAX_INPUT_SIDE / Math.max(bmp.width, bmp.height));
  const iw = Math.max(1, Math.round(bmp.width * k));
  const ih = Math.max(1, Math.round(bmp.height * k));
  const a = makeCanvas(iw, ih);
  a.ctx.drawImage(bmp, 0, 0, iw, ih);
  bmp.close();
  const cleaned = cleanupSignature(a.ctx.getImageData(0, 0, iw, ih), strength);

  const s = Math.min(1, MAX_SIG_WIDTH / cleaned.width);
  const ow = Math.max(1, Math.round(cleaned.width * s));
  const oh = Math.max(1, Math.round(cleaned.height * s));
  const src = makeCanvas(cleaned.width, cleaned.height);
  src.ctx.putImageData(cleaned, 0, 0);
  const dst = makeCanvas(ow, oh);
  dst.ctx.imageSmoothingQuality = 'high';
  dst.ctx.drawImage(src.canvas, 0, 0, ow, oh);
  const blob = await toPngBlob(dst.canvas);
  return { png: new Uint8Array(await blob.arrayBuffer()), w: ow, h: oh };
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type AnyCtx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function makeCanvas(w: number, h: number): { canvas: AnyCanvas; ctx: AnyCtx } {
  const canvas: AnyCanvas =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as AnyCtx | null;
  if (!ctx) throw new Error('Canvas is not available');
  return { canvas, ctx };
}

function toPngBlob(c: AnyCanvas): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type: 'image/png' });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png'));
}
