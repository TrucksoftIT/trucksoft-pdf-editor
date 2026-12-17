import { test, expect, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

const fixture = (name: string) => `tests/fixtures/${name}`;

async function open(page: Page, name: string) {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles(fixture(name));
}

const pageBox = async (page: Page, index: number) => (await page.locator(`[data-page="${index}"]`).boundingBox())!;

test('mixed.pdf shows 5 pages and page 4 is landscape', async ({ page }) => {
  await open(page, 'mixed.pdf');
  await expect(page.locator('[data-page]')).toHaveCount(5);
  const b = await pageBox(page, 3);
  expect(b.width).toBeGreaterThan(b.height);
});

test('a password-protected PDF shows the exact message', async ({ page }) => {
  await open(page, 'locked.pdf');
  await expect(page.getByText('This file is password-protected. Remove the password first, then open it again.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
});

test('a non-PDF shows the not-a-pdf message', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf at all') });
  await expect(page.getByText("This file isn't a PDF we can open.")).toBeVisible();
});

test('a digitally signed PDF asks first; Cancel returns, Continue opens', async ({ page }) => {
  await open(page, 'signed.pdf');
  await expect(page.getByText('This PDF has a digital signature. Saving changes will make that signature invalid.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();

  await page.locator('input[type=file]').setInputFiles(fixture('signed.pdf'));
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-page]').first()).toBeVisible();
});

test('Close returns to the open screen', async ({ page }) => {
  await open(page, 'label.pdf');
  await expect(page.locator('[data-page]').first()).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
});

test('zoom + and - change the page width', async ({ page }) => {
  await open(page, 'mixed.pdf');
  const w0 = (await pageBox(page, 0)).width;
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await pageBox(page, 0)).width).toBeGreaterThan(w0 + 1);
  const w1 = (await pageBox(page, 0)).width;
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(async () => (await pageBox(page, 0)).width).toBeLessThan(w1 - 1);
});

test('first page renders pixels onto its canvas', async ({ page }) => {
  await open(page, 'label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await expect.poll(() =>
    page.evaluate(() => {
      const c = document.querySelector('[data-page="0"]')!.parentElement!.querySelector('canvas')!;
      if (!c.width) return false;
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4) if (d[i] < 128) return true; // some dark text pixel
      return false;
    }),
  ).toBe(true);
});

test('fit width fills the phone viewport minus gutters with no horizontal scroll', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-chrome');
  await open(page, 'mixed.pdf');
  await expect(page.locator('[data-page]')).toHaveCount(5);
  const vw = page.viewportSize()!.width;
  const b = await pageBox(page, 0);
  expect(b.width).toBeCloseTo(vw - 32, 0);
  for (let i = 0; i < 5; i++) {
    const p = await pageBox(page, i);
    expect(p.x).toBeGreaterThanOrEqual(15.5);
    expect(p.x + p.width).toBeLessThanOrEqual(vw - 15.5);
  }
  const overflow = await page.evaluate(() => {
    const s = document.querySelector('.scroller')!;
    return s.scrollWidth - s.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(0);
});

test('zoom scales every page by the same factor and returns to fit', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-chrome');
  await open(page, 'mixed.pdf');
  await expect(page.locator('[data-page]')).toHaveCount(5);
  const vw = page.viewportSize()!.width;
  const before = await Promise.all([0, 1, 2, 3, 4].map(async (i) => (await pageBox(page, i)).width));
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => (await pageBox(page, 0)).width).toBeGreaterThan(before[0] * 1.1);
  const after = await Promise.all([0, 1, 2, 3, 4].map(async (i) => (await pageBox(page, i)).width));
  const ratios = after.map((w, i) => w / before[i]);
  for (const r of ratios) expect(Math.abs(r / ratios[0] - 1)).toBeLessThan(0.01);
  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(async () => (await pageBox(page, 0)).width).toBeCloseTo(before[0], 0);
  for (let i = 0; i < 5; i++) expect((await pageBox(page, i)).width).toBeLessThanOrEqual(vw - 31);
});

test('two-finger pinch zooms and keeps the midpoint in place', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-chrome');
  await open(page, 'label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  const box = await pageBox(page, 0);
  const w0 = box.width;
  // A point on the page under the pinch midpoint, as a fraction of the page.
  const mx = box.x + box.width / 2;
  const my = box.y + 120;
  const fx = (mx - box.x) / box.width;
  const fy = (my - box.y) / box.height;
  const cdp = await page.context().newCDPSession(page);
  const pts = (d: number) => [
    { x: mx - d, y: my, id: 1 },
    { x: mx + d, y: my, id: 2 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(30) });
  for (let d = 40; d <= 100; d += 10) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await pageBox(page, 0)).width).toBeGreaterThan(w0 * 1.5);
  const b = await pageBox(page, 0);
  expect(Math.abs(b.x + fx * b.width - mx)).toBeLessThan(20);
  expect(Math.abs(b.y + fy * b.height - my)).toBeLessThan(20);
});

test('Close asks before throwing away unsaved edits; Keep editing keeps them, Discard closes', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await page.locator('.toolbar').getByRole('button', { name: 'Tick', exact: true }).click();
  const b = await pageBox(page, 0);
  if (info.project.name === 'mobile-chrome') await page.touchscreen.tap(b.x + b.width / 2, b.y + 150);
  else await page.mouse.click(b.x + b.width / 2, b.y + 150);
  const ticks = page.locator('[data-item-id][data-kind="tick"]');
  await expect(ticks).toHaveCount(1);

  await page.getByRole('button', { name: 'Close' }).click();
  const dlg = page.getByRole('alertdialog');
  await expect(dlg.getByRole('heading', { name: 'Discard your changes?' })).toBeVisible();
  await expect(dlg).toContainText("Your edits to this PDF haven't been saved.");
  // The editor's shortcuts are off behind the dialog: these would delete or undo the selected tick.
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+z');
  await dlg.getByRole('button', { name: 'Keep editing' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(ticks).toHaveCount(1);

  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
});

const canvasWidth = (page: Page, i: number) =>
  page.evaluate((i) => document.querySelector(`[data-page="${i}"]`)?.parentElement?.querySelector('canvas')?.width ?? -1, i);

test('a page scrolled far out of view gives its canvas memory back, and draws again on return', async ({ page }) => {
  await open(page, 'mixed.pdf');
  await expect.poll(() => canvasWidth(page, 0)).toBeGreaterThan(0);
  await page.locator('.scroller').evaluate((s) => (s.scrollTop = s.scrollHeight));
  await expect.poll(() => canvasWidth(page, 0)).toBe(0);
  await page.locator('.scroller').evaluate((s) => (s.scrollTop = 0));
  await expect.poll(() => canvasWidth(page, 0)).toBeGreaterThan(0);
});

test('a page that cannot be drawn says so, with no uncaught error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // No 2D canvas at all: every page render fails.
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
  });
  await open(page, 'label.pdf');
  await expect(page.locator('.page').first().getByText("This page couldn't be shown")).toBeVisible();
  expect(errors).toEqual([]);
});

test('pinching on a late page of a long document keeps the midpoint in place', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-chrome');
  // Page gaps do not scale with zoom; 25 of them above the pinch would add up to hundreds of px of drift.
  const doc = await PDFDocument.create();
  for (let i = 0; i < 30; i++) doc.addPage([595, 842]);
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: 'long.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  const target = page.locator('[data-page="24"]');
  await target.scrollIntoViewIfNeeded();
  const box = await pageBox(page, 24);
  const w0 = box.width;
  const mx = box.x + box.width / 2;
  const my = box.y + Math.min(120, box.height / 2);
  const fx = (mx - box.x) / box.width;
  const fy = (my - box.y) / box.height;
  const cdp = await page.context().newCDPSession(page);
  const pts = (d: number) => [
    { x: mx - d, y: my, id: 1 },
    { x: mx + d, y: my, id: 2 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(30) });
  for (let d = 40; d <= 100; d += 10) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => (await pageBox(page, 24)).width).toBeGreaterThan(w0 * 1.5);
  const b = await pageBox(page, 24);
  expect(Math.abs(b.x + fx * b.width - mx)).toBeLessThan(20);
  expect(Math.abs(b.y + fy * b.height - my)).toBeLessThan(20);
});

test('Ctrl + wheel (a trackpad pinch) zooms the document, not the browser page', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chrome', 'trackpads are on computers');
  await open(page, 'label.pdf');
  const b = await pageBox(page, 0);
  const w0 = b.width;
  await page.mouse.move(b.x + b.width / 2, b.y + 200);
  await page.keyboard.down('Control');
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await pageBox(page, 0)).width).toBeGreaterThan(w0 * 1.3);
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);
});
