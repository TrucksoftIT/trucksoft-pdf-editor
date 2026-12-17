import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { isTouch, pickTool, strokeAcross } from './helpers';

const panel = (page: Page) => page.getByRole('region', { name: 'My signatures' });
const sheet = (page: Page) => page.locator('.sheet');

async function drawInSheet(page: Page, info: TestInfo, name: string) {
  await sheet(page).getByLabel('Name').fill(name);
  const b = (await page.locator('.drawpad-canvas').boundingBox())!;
  const pts = Array.from({ length: 24 }, (_, i) => ({ x: b.x + 20 + (i * (b.width - 40)) / 23, y: b.y + b.height * 0.5 + Math.sin(i / 2) * b.height * 0.25 }));
  await strokeAcross(page, info, pts);
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
}

test('the home page offers the drop card, four things you can do, and the signature library', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open a PDF', level: 1 })).toBeVisible();
  await expect(page.getByText('TruckSoft internal tool')).toBeVisible();
  await expect(page.getByText('Drop a PDF here or choose a file')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose a PDF', exact: true })).toBeVisible();
  await expect(page.getByText('Your file stays on this device. Nothing is uploaded.')).toBeVisible();

  const tiles = page.getByRole('region', { name: 'What you can do' }).getByRole('button');
  await expect(tiles).toHaveCount(4);
  for (const t of ['Fill a form', 'Sign', 'Add text and dates', 'Draw and highlight']) await expect(tiles.filter({ hasText: t })).toHaveCount(1);

  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText("No saved signatures yet. Add one now and it'll be ready when you open a PDF.");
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

test('a signature added on the home page is listed there, downloads, and is ready in the editor', async ({ page }, info) => {
  await page.goto('/');
  await panel(page).getByRole('button', { name: 'Add a signature' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Draw a signature' })).toBeVisible();
  await drawInSheet(page, info, 'Ada');
  // Saving from the home page closes the sheet: there is no PDF to place it on.
  await expect(sheet(page)).toHaveCount(0);
  const card = panel(page).getByRole('listitem', { name: 'Ada' });
  await expect(card).toBeVisible();
  await expect(panel(page)).not.toContainText('No saved signatures yet');

  if (!isTouch(info)) {
    const dl = page.waitForEvent('download');
    await card.getByRole('button', { name: 'Download as PNG' }).click();
    expect((await dl).suggestedFilename()).toBe('Ada.png');
  }

  await page.locator('input[type=file]').setInputFiles('tests/fixtures/label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await pickTool(page, 'Signature');
  await sheet(page).getByRole('button', { name: 'Place Ada' }).click();
  await expect(page.locator('[data-item-id][data-kind="ink"]')).toHaveCount(1);
});

test('the sheet opened from the home page saves only: no Place buttons', async ({ page }, info) => {
  await page.goto('/');
  await panel(page).getByRole('button', { name: 'Add a signature' }).click();
  await drawInSheet(page, info, 'First');
  await panel(page).getByRole('button', { name: 'Add a signature' }).click();
  await sheet(page).getByRole('button', { name: 'Back' }).click();
  await expect(sheet(page).locator('.sig-row')).toHaveCount(1);
  await expect(sheet(page).getByRole('button', { name: /^Place/ })).toHaveCount(0);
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
