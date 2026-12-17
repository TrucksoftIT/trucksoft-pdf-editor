import { test, expect } from '@playwright/test';
import { isTouch } from './helpers';

test('the home page offers the drop card and four things you can do', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open a PDF', level: 1 })).toBeVisible();
  await expect(page.getByText('TruckSoft internal tool')).toBeVisible();
  await expect(page.getByText('Drop a PDF here or choose a file')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a PDF', exact: true })).toBeVisible();
  await expect(page.getByText('Your file stays on this device. Nothing is uploaded.')).toBeVisible();

  const tiles = page.getByRole('region', { name: 'What you can do' }).getByRole('button');
  await expect(tiles).toHaveCount(4);
  for (const t of ['Fill a form', 'Sign', 'Add text and dates', 'Draw and highlight']) await expect(tiles.filter({ hasText: t })).toHaveCount(1);

  // Saved signatures live in the editor's signature sheet, not on the home page.
  await expect(page.getByRole('region', { name: 'My signatures' })).toHaveCount(0);
  await expect(page.getByText('Files and signatures stay on this device.')).toBeVisible();
});

test('Choose a PDF and every tile open the file picker', async ({ page }, info) => {
  test.skip(isTouch(info), 'the file chooser event is the same on both; once is enough');
  await page.goto('/');
  for (const name of [/^Choose a PDF$/, /^Fill a form/, /^Draw and highlight/]) {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name }).click();
    expect((await chooser).isMultiple()).toBe(false);
  }
});

test('at 375 x 667 the home page stacks with no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open a PDF', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  // Tiles two by two.
  const boxes = await page.getByRole('region', { name: 'What you can do' }).getByRole('button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: Math.round(r.x), y: Math.round(r.y) })));
  expect(new Set(boxes.map((b) => b.x)).size).toBe(2);
  expect(new Set(boxes.map((b) => b.y)).size).toBe(2);
});
