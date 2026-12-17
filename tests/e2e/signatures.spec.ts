import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { openFixture, strokeAcross, toolButton } from './helpers';

// The EXIF test reads the placed image's bytes with fetch(blob:), which the app's CSP (connect-src 'self') rightly blocks;
// CSP itself is covered in privacy.spec.ts.
test.use({ bypassCSP: true });

const sheet = (page: Page) => page.locator('.sheet');
const rows = (page: Page) => sheet(page).locator('.sig-row');
const inks = (page: Page) => page.locator('[data-item-id][data-kind="ink"]');

async function openSheet(page: Page) {
  await toolButton(page, 'Sign').click();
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
