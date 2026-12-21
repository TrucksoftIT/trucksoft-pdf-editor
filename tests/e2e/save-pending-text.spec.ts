import { readFile } from 'node:fs/promises';
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { isTouch, openFixture, pickTool } from './helpers';

// The first text on a page waits for the label-snapping chunk before it becomes an item. On a slow
// connection Save could be pressed in that gap and wrote the PDF without the text, silently.
// Blocked service worker: it would answer from its precache and hide the slow download.
test.use({ serviceWorkers: 'block' });

const A4_W = 595;
const SLOW_MS = 2000;

async function slowSnap(page: Page) {
  let hits = 0;
  await page.route(/\/assets\/textLines-.*\.js$/, async (route) => {
    hits += 1;
    await new Promise((r) => setTimeout(r, SLOW_MS));
    await route.continue();
  });
  return () => hits;
}

async function typeBesideLabel(page: Page, info: TestInfo, text: string) {
  await pickTool(page, 'Text');
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  const z = b.width / A4_W;
  const at = [b.x + 147 * z, b.y + 138 * z] as const;
  if (isTouch(info)) await page.touchscreen.tap(...at);
  else await page.mouse.click(...at);
  await page.locator('.draft input[type=text]').fill(text);
}

async function savedText(page: Page, press: () => Promise<void>) {
  const dl = page.waitForEvent('download');
  await press();
  const bytes = await readFile((await (await dl).path())!);
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
  return (await (await doc.getPage(1)).getTextContent()).items as { str: string; transform: number[] }[];
}

const saveButton = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true }));
});

for (const enter of [true, false]) {
  test(`Save waits for text still being placed (${enter ? 'after Enter' : 'without Enter'})`, async ({ page }, info) => {
    const hits = await slowSnap(page);
    await openFixture(page, 'label.pdf');
    await typeBesideLabel(page, info, 'Ada Obi');
    if (enter) await page.keyboard.press('Enter');
    const items = await savedText(page, () => saveButton(page).click());
    expect(hits()).toBe(1); // the slow path really ran
    const typed = items.find((i) => i.str === 'Ada Obi');
    expect(typed).toBeTruthy();
    // It also waited for the snap, not just the text.
    const label = items.find((i) => i.str.startsWith('Full name'))!;
    expect(Math.abs(typed!.transform[5] - label.transform[5])).toBeLessThan(0.5);
    await expect(page.locator('[data-item-id][data-kind="text"]')).toHaveCount(1);
  });
}

test('Save includes text whose box is still open and focused', async ({ page }, info) => {
  // iOS Safari does not move focus to a tapped button, so the box never blurs; a scripted click is the same.
  await openFixture(page, 'label.pdf');
  await typeBesideLabel(page, info, 'Ada Obi');
  const items = await savedText(page, () => saveButton(page).evaluate((b: HTMLElement) => b.click()));
  expect(items.some((i) => i.str === 'Ada Obi')).toBe(true);
});

test('text still being placed is checked for characters the font cannot draw', async ({ page }, info) => {
  await slowSnap(page);
  await openFixture(page, 'label.pdf');
  await typeBesideLabel(page, info, 'Ada 😀');
  await page.keyboard.press('Enter');
  await saveButton(page).click();
  await expect(page.getByRole('alertdialog')).toContainText('😀');
});
