import { describe, expect, it } from 'vitest';
import { EXPORT_WIDTH, exportSize, imageFileName, paintSignature, type PaintTarget } from '../../src/signatures/image';
import type { SavedSignature } from '../../src/signatures/store';

const ink: SavedSignature = { id: 'a', name: 'Ada', createdAt: 1, kind: 'ink', ink: { paths: ['M0 0L10 0L10 5Z', 'M2 2L4 4Z'], box: { w: 200, h: 50 } } };
const upload: SavedSignature = { id: 'b', name: 'Photo', createdAt: 1, kind: 'image', png: new Uint8Array([1]), w: 600, h: 200 };

// Records what is drawn, in order, so the tests can check the recipe without a real canvas.
function recorder(): PaintTarget & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    set fillStyle(v: string) {
      log.push(`fillStyle ${v}`);
    },
    fillRect: (x, y, w, h) => log.push(`fillRect ${x} ${y} ${w} ${h}`),
    setTransform: (a, b, c, d, e, f) => log.push(`setTransform ${[a, b, c, d, e, f].map((n) => +n.toFixed(4)).join(' ')}`),
    fill: (p) => log.push(`fill ${String(p)}`),
    drawImage: (_img, x, y, w, h) => log.push(`drawImage ${x} ${y} ${w} ${h}`),
    set imageSmoothingQuality(v: ImageSmoothingQuality) {
      log.push(`smoothing ${v}`);
    },
  };
}

const path = (d: string) => `path(${d})`;

describe('exportSize', () => {
  it('is 1200 px wide and keeps the aspect ratio', () => {
    expect(EXPORT_WIDTH).toBe(1200);
    expect(exportSize({ w: 200, h: 50 })).toEqual({ w: 1200, h: 300 });
    expect(exportSize({ w: 600, h: 200 })).toEqual({ w: 1200, h: 400 });
    expect(exportSize({ w: 3, h: 1 })).toEqual({ w: 1200, h: 400 });
  });

  it('never makes an image less than 1 px tall', () => {
    expect(exportSize({ w: 10000, h: 1 })).toEqual({ w: 1200, h: 1 });
  });
});

describe('imageFileName', () => {
  it('is the signature name plus the format', () => {
    expect(imageFileName('Ada Obi', 'jpg')).toBe('Ada Obi.jpg');
    expect(imageFileName('Ada Obi', 'png')).toBe('Ada Obi.png');
  });

  it('drops characters a file name cannot hold', () => {
    expect(imageFileName('Ada/Obi: "final"?', 'png')).toBe('Ada Obi final.png');
    expect(imageFileName('a<b>c|d*e\\f', 'jpg')).toBe('a b c d e f.jpg');
    expect(imageFileName('tab\there\nnewline', 'jpg')).toBe('tab here newline.jpg');
    // Windows will not save a name ending in a dot or space, and a leading dot hides the file.
    expect(imageFileName('..Ada.. ', 'png')).toBe('Ada.png');
  });

  it('falls back to "Signature" when nothing usable is left', () => {
    expect(imageFileName('', 'png')).toBe('Signature.png');
    expect(imageFileName('  ///  ', 'jpg')).toBe('Signature.jpg');
    expect(imageFileName('CON', 'jpg')).toBe('Signature.jpg');
  });

  it('keeps long names to a sensible length', () => {
    expect(imageFileName('x'.repeat(300), 'png')).toBe(`${'x'.repeat(100)}.png`);
  });
});

describe('paintSignature', () => {
  it('JPG: flattens drawn ink onto white, in black, scaled from the ink box', () => {
    const ctx = recorder();
    paintSignature(ctx, ink, 'jpg', { w: 1200, h: 300 }, { path });
    expect(ctx.log).toEqual([
      'fillStyle #ffffff',
      'fillRect 0 0 1200 300',
      'setTransform 6 0 0 6 0 0',
      'fillStyle #000000',
      'fill path(M0 0L10 0L10 5Z)',
      'fill path(M2 2L4 4Z)',
    ]);
  });

  it('PNG: leaves the background transparent', () => {
    const ctx = recorder();
    paintSignature(ctx, ink, 'png', { w: 1200, h: 300 }, { path });
    expect(ctx.log.some((l) => l.startsWith('fillRect'))).toBe(false);
    expect(ctx.log).toContain('fillStyle #000000');
  });

  it('draws an uploaded signature from its own PNG, over white only for JPG', () => {
    const img = {} as CanvasImageSource;
    const jpg = recorder();
    paintSignature(jpg, upload, 'jpg', { w: 1200, h: 400 }, { path, image: img });
    expect(jpg.log).toEqual(['fillStyle #ffffff', 'fillRect 0 0 1200 400', 'smoothing high', 'drawImage 0 0 1200 400']);
    const png = recorder();
    paintSignature(png, upload, 'png', { w: 1200, h: 400 }, { path, image: img });
    expect(png.log).toEqual(['smoothing high', 'drawImage 0 0 1200 400']);
  });

  it('refuses an uploaded signature without its decoded image', () => {
    expect(() => paintSignature(recorder(), upload, 'png', { w: 1200, h: 400 }, { path })).toThrow();
  });
});
