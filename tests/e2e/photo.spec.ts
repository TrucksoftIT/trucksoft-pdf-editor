import { test, expect } from '@playwright/test';
import { openFixture, toolButton } from './helpers';

// Bytes of a JPEG that Chrome encodes from a 4000x3000 canvas (12 MP, like a phone camera), with an
// EXIF Orientation=6 segment spliced in. Built here, not committed: a 12 MP fixture would be megabytes.
// The scribble is horizontal when the photo is viewed upright, so vertical in the stored pixels.
async function sidewaysPhoto(page: import('@playwright/test').Page): Promise<Buffer> {
  const b64 = await page.evaluate(async () => {
    const W = 4000, H = 3000;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#cccccb';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#232323';
    ctx.lineWidth = 60;
    ctx.lineCap = 'round';
    ctx.beginPath();
    // Upright (u, v) is stored at (x, y) = (v, H - 1 - u) for Orientation 6.
    for (let t = 0; t <= 1; t += 0.002) {
      const u = 500 + t * 2000;
      const v = 1700 + Math.sin(t * 22) * 500 * Math.sin(t * Math.PI);
      if (t === 0) ctx.moveTo(v, H - 1 - u);
      else ctx.lineTo(v, H - 1 - u);
    }
    ctx.stroke();
    const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/jpeg', 0.8));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  });
  const jpg = Buffer.from(b64, 'base64');
  // APP1 "Exif" segment: big-endian TIFF, one IFD entry (tag 0x0112 Orientation, SHORT, value 6).
  const app1 = Buffer.from([
    0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
  // Chrome's encoder writes JFIF (APP0) right after SOI; EXIF may follow it, so inserting after SOI is fine.
  return Buffer.concat([jpg.subarray(0, 2), app1, jpg.subarray(2)]);
}

test('a sideways 12 MP photo of a signature comes out upright, at most 1200 px wide, quickly', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  const photo = await sidewaysPhoto(page);
  expect(photo.length).toBeGreaterThan(1000);

  await toolButton(page, 'Sign').click();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Upload photo' }).click();
  const t0 = Date.now();
  await sheet.locator('input[type=file]').setInputFiles({ name: 'sig.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(sheet.locator('img.sig-preview')).toBeVisible({ timeout: 30_000 });
  const elapsed = Date.now() - t0;
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet.locator('.sig-row')).toHaveCount(1);

  // Read back what the library stored.
  const saved = await page.evaluate(
    () =>
      new Promise<{ kind: string; w: number; h: number }>((resolve, reject) => {
        const open = indexedDB.open('ts-pdf-editor');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('signatures').objectStore('signatures').getAll();
          all.onsuccess = () => resolve(all.result[0]);
          all.onerror = () => reject(all.error);
        };
      }),
  );
  expect(saved.kind).toBe('image');
  expect(saved.w).toBeGreaterThan(saved.h); // upright: the scribble is wider than tall
  expect(saved.w).toBeLessThanOrEqual(1200);
  // Phones are far slower than the CI desktop, so only the desktop run enforces the budget.
  if (info.project.name === 'desktop-chrome') expect(elapsed).toBeLessThan(5000);
});
