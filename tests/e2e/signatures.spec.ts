import { readFile } from 'node:fs/promises';
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { isTouch, openFixture, pickTool, strokeAcross, toolButton } from './helpers';

// The EXIF test reads the placed image's bytes with fetch(blob:), which the app's CSP (connect-src 'self') rightly blocks;
// CSP itself is covered in privacy.spec.ts.
test.use({ bypassCSP: true });

const sheet = (page: Page) => page.locator('.sheet');
const rows = (page: Page) => sheet(page).locator('.sig-row');
const inks = (page: Page) => page.locator('[data-item-id][data-kind="ink"]');

async function openSheet(page: Page) {
  await pickTool(page, 'Signature');
  await expect(sheet(page)).toBeVisible();
}

async function drawAndSave(page: Page, info: TestInfo, name?: string) {
  await sheet(page).getByRole('button', { name: 'Draw new' }).click();
  if (name) await sheet(page).getByLabel('Name').fill(name);
  const b = (await page.locator('.drawpad-canvas').boundingBox())!;
  const pts = Array.from({ length: 24 }, (_, i) => ({ x: b.x + 20 + (i * (b.width - 40)) / 23, y: b.y + b.height * 0.5 + Math.sin(i / 2) * b.height * 0.25 }));
  await strokeAcross(page, info, pts);
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page).getByRole('heading', { name: 'My signatures' })).toBeVisible();
}

test('a drawn signature is saved on the device and survives a reload', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await drawAndSave(page, info, 'Work');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Work');

  await page.reload();
  await page.locator('input[type=file]').setInputFiles('tests/fixtures/label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await openSheet(page);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Work');
});

test('tapping a saved signature places it on the page, selected', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await drawAndSave(page, info);
  await sheet(page).getByRole('button', { name: 'Place Signature' }).click();
  await expect(sheet(page)).toHaveCount(0);

  await expect(inks(page)).toHaveCount(1);
  await expect(inks(page)).toHaveAttribute('data-selected', 'true');
  await expect(toolButton(page, 'Select')).toHaveAttribute('aria-pressed', 'true');
  // Width 160 pt at the current zoom, inside page 1.
  const pageBox = (await page.locator('[data-page="0"]').boundingBox())!;
  const item = (await inks(page).boundingBox())!;
  expect(item.x).toBeGreaterThanOrEqual(pageBox.x - 1);
  expect(item.x + item.width).toBeLessThanOrEqual(pageBox.x + pageBox.width + 1);
  // It can be placed again, repeatedly.
  await openSheet(page);
  await sheet(page).getByRole('button', { name: 'Place Signature' }).click();
  await expect(inks(page)).toHaveCount(2);
});

test('an uploaded photo is cleaned up to a transparent signature, then saved', async ({ page }) => {
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await sheet(page).getByRole('button', { name: 'Upload photo' }).click();
  await sheet(page).locator('input[type=file]').setInputFiles('tests/fixtures/sig-photo.jpg');
  const preview = sheet(page).locator('img.sig-preview');
  await expect(preview).toBeVisible();

  const corners = await preview.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const a = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3];
    return [a(0, 0), a(c.width - 1, 0), a(0, c.height - 1), a(c.width - 1, c.height - 1)];
  });
  expect(corners).toEqual([0, 0, 0, 0]);

  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Signature');
  await sheet(page).getByRole('button', { name: 'Place Signature' }).click();
  await expect(page.locator('[data-item-id][data-kind="image"]')).toHaveCount(1);
});

test('deleting a signature can be undone from the toast', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await drawAndSave(page, info, 'Keep me');
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(rows(page)).toHaveCount(0);
  await sheet(page).getByRole('status').getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Keep me');
});

test('a failed Undo keeps the toast and says so, and a second Undo brings the signature back', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await drawAndSave(page, info, 'Keep me');
  await sheet(page).getByRole('button', { name: 'Delete' }).click();
  await expect(rows(page)).toHaveCount(0);
  // Storage refuses writes for a moment (quota, or iOS dropping the connection).
  await page.evaluate(() => {
    const w = window as unknown as { __put: typeof IDBObjectStore.prototype.put };
    w.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  const toast = sheet(page).getByRole('status');
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(sheet(page).getByRole('alert')).toContainText("couldn't be restored");
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = (window as unknown as { __put: typeof IDBObjectStore.prototype.put }).__put;
  });
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Keep me');
  await expect(sheet(page).getByRole('alert')).toHaveCount(0);
});

test('renaming keeps the new name, and a blank name falls back to Signature', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await drawAndSave(page, info, 'Old');
  await sheet(page).getByRole('button', { name: 'Rename' }).click();
  await sheet(page).getByLabel('Signature name').fill('New');
  await page.keyboard.press('Enter');
  await expect(rows(page).first()).toContainText('New');
  await sheet(page).getByRole('button', { name: 'Rename' }).click();
  await sheet(page).getByLabel('Signature name').fill('   ');
  await page.keyboard.press('Enter');
  await expect(rows(page).first()).toContainText('Signature');
});

test('Escape closes the sheet', async ({ page }) => {
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
});

test('"Sign here" places the signature inside the signature field', async ({ page }, info) => {
  await openFixture(page, 'form.pdf');
  await page.locator('.sign-here').click();
  await expect(sheet(page)).toBeVisible();
  await drawAndSave(page, info);
  await sheet(page).getByRole('button', { name: 'Place Signature' }).click();

  await expect(inks(page)).toHaveCount(1);
  const field = (await page.locator('.field:has(.sign-here)').boundingBox())!;
  const item = (await inks(page).boundingBox())!;
  const tol = 1.5;
  expect(item.x).toBeGreaterThanOrEqual(field.x - tol);
  expect(item.y).toBeGreaterThanOrEqual(field.y - tol);
  expect(item.x + item.width).toBeLessThanOrEqual(field.x + field.width + tol);
  expect(item.y + item.height).toBeLessThanOrEqual(field.y + field.height + tol);
});

test('the Image tool places a photo at most half the page wide, not as a signature', async ({ page }) => {
  await openFixture(page, 'label.pdf');
  await page.locator('input[aria-label="Choose an image to place"]').setInputFiles('tests/fixtures/sig-photo.jpg');
  const img = page.locator('[data-item-id][data-kind="image"]');
  await expect(img).toHaveCount(1);
  const pageBox = (await page.locator('[data-page="0"]').boundingBox())!;
  const b = (await img.boundingBox())!;
  expect(b.width).toBeLessThanOrEqual(pageBox.width * 0.5 + 1);
  expect(b.width).toBeGreaterThan(pageBox.width * 0.45);
  await expect(toolButton(page, 'Select')).toHaveAttribute('aria-pressed', 'true');
});

test('an EXIF-rotated JPEG is placed upright: portrait rect and portrait pixels', async ({ page }) => {
  await openFixture(page, 'label.pdf');
  await page.locator('input[aria-label="Choose an image to place"]').setInputFiles('tests/fixtures/photo-rotated.jpg');
  const img = page.locator('[data-item-id][data-kind="image"]');
  await expect(img).toHaveCount(1);
  const b = (await img.boundingBox())!;
  expect(b.height).toBeGreaterThan(b.width);
  // What the exporter embeds are these bytes; ignoring EXIF they must already be portrait.
  const dims = await img.locator('image').evaluate(async (el) => {
    const blob = await (await fetch(el.getAttribute('href')!)).blob();
    const bmp = await createImageBitmap(blob, { imageOrientation: 'none' });
    return { w: bmp.width, h: bmp.height };
  });
  expect(dims.h).toBeGreaterThan(dims.w);
});

// Decodes an image in the browser and reports its size, its top-left pixel and its darkest opaque pixel.
async function inspectImage(page: Page, bytes: Buffer, type: string) {
  return page.evaluate(
    async ({ b64, type }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bin], { type }));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
      let darkest = 255;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) darkest = Math.min(darkest, Math.max(d[i], d[i + 1], d[i + 2]));
      return { w: bmp.width, h: bmp.height, corner: Array.from(d.slice(0, 4)), darkest };
    },
    { b64: bytes.toString('base64'), type },
  );
}

// The saved signature's own size, read back from IndexedDB, to check the export keeps its shape.
const savedBox = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ w: number; h: number }>((resolve, reject) => {
        const open = indexedDB.open('ts-pdf-editor');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const get = open.result.transaction('signatures').objectStore('signatures').getAll();
          get.onsuccess = () => {
            const s = get.result[0];
            resolve(s.kind === 'ink' ? s.ink.box : { w: s.w, h: s.h });
            open.result.close();
          };
        };
      }),
  );

const FORMATS = [
  { button: 'Download as JPG', ext: 'jpg', type: 'image/jpeg', magic: [0xff, 0xd8, 0xff] },
  { button: 'Download as PNG', ext: 'png', type: 'image/png', magic: [0x89, 0x50, 0x4e, 0x47] },
] as const;

async function checkImage(page: Page, bytes: Buffer, f: (typeof FORMATS)[number]) {
  expect([...bytes.subarray(0, f.magic.length)]).toEqual([...f.magic]);
  const box = await savedBox(page);
  const img = await inspectImage(page, bytes, f.type);
  expect(img.w).toBe(1200);
  expect(img.h).toBe(Math.round((box.h / box.w) * 1200));
  // JPG is flattened on white; PNG keeps a transparent background. Both carry dark ink.
  if (f.ext === 'jpg') {
    expect(img.corner[3]).toBe(255);
    expect(Math.min(...img.corner.slice(0, 3))).toBeGreaterThanOrEqual(250);
  } else {
    expect(img.corner[3]).toBe(0);
  }
  expect(img.darkest).toBeLessThan(80);
}

test('a computer downloads a saved signature as a 1200 px JPG on white and a transparent PNG', async ({ page }, info) => {
  test.skip(isTouch(info), 'phones get the Share / Download dialog');
  // Even where the browser says it could share, a computer downloads.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true }));
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await drawAndSave(page, info, 'Ada/Obi: final');
  await sheet(page).getByRole('button', { name: 'Download image', exact: true }).click();
  for (const f of FORMATS) {
    const dl = page.waitForEvent('download');
    await sheet(page).getByRole('button', { name: f.button, exact: true }).click();
    const d = await dl;
    expect(d.suggestedFilename()).toBe(`Ada Obi final.${f.ext}`);
    await checkImage(page, await readFile((await d.path())!), f);
  }
  await expect(page.getByRole('dialog', { name: /is ready/ })).toHaveCount(0);
});

test('an uploaded signature downloads from its own image, on white for JPG and transparent for PNG', async ({ page }, info) => {
  test.skip(isTouch(info), 'phones get the Share / Download dialog');
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await sheet(page).getByRole('button', { name: 'Upload photo' }).click();
  await sheet(page).locator('input[type=file]').setInputFiles('tests/fixtures/sig-photo.jpg');
  await expect(sheet(page).locator('img.sig-preview')).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await sheet(page).getByRole('button', { name: 'Download image', exact: true }).click();
  for (const f of FORMATS) {
    const dl = page.waitForEvent('download');
    await sheet(page).getByRole('button', { name: f.button, exact: true }).click();
    const d = await dl;
    expect(d.suggestedFilename()).toBe(`Signature.${f.ext}`);
    await checkImage(page, await readFile((await d.path())!), f);
  }
});

test('on a phone, a signature image goes through the same Share / Download dialog as a PDF', async ({ page }, info) => {
  test.skip(!isTouch(info), 'computers download directly');
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: File[] };
    w.__shared = [];
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: async (data: { files: File[] }) => void w.__shared.push(data.files[0]) });
  });
  await openFixture(page, 'label.pdf');
  await openSheet(page);
  await drawAndSave(page, info, 'Ada');
  await sheet(page).getByRole('button', { name: 'Download image', exact: true }).click();

  for (const f of FORMATS) {
    await sheet(page).getByRole('button', { name: f.button, exact: true }).click();
    const dlg = page.getByRole('dialog', { name: `Your image is ready: Ada.${f.ext}` });
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Share' }).click();
    await expect(dlg).toHaveCount(0);
    const shared = await page.evaluate(async () => {
      const file = (window as unknown as { __shared: File[] }).__shared.at(-1)!;
      const b = new Uint8Array(await file.arrayBuffer());
      let s = '';
      for (const x of b) s += String.fromCharCode(x);
      return { name: file.name, type: file.type, b64: btoa(s) };
    });
    expect(shared).toMatchObject({ name: `Ada.${f.ext}`, type: f.type });
    await checkImage(page, Buffer.from(shared.b64, 'base64'), f);
  }

  // Download from the dialog works too, and the sheet is still there afterwards.
  await sheet(page).getByRole('button', { name: 'Download as PNG', exact: true }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Your image is ready: Ada.png' }).getByRole('button', { name: 'Download' }).click();
  expect((await dl).suggestedFilename()).toBe('Ada.png');
  await expect(sheet(page).getByRole('heading', { name: 'My signatures' })).toBeVisible();
});
