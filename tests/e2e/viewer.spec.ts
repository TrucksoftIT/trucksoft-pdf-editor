import { test, expect, type Page } from '@playwright/test';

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
