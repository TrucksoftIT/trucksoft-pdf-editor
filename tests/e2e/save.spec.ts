import { readFile } from 'node:fs/promises';
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { openFixture, isTouch, strokeAcross, toolButton } from './helpers';

const A4_W = 595;

async function tapAt(page: Page, info: TestInfo, x: number, y: number) {
  if (isTouch(info)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

async function addName(page: Page, info: TestInfo, text: string) {
  await toolButton(page, 'Text').click();
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  const z = b.width / A4_W;
  // "Full name:" ends near x 127, baseline 142; tap 20 pt to its right.
  await tapAt(page, info, b.x + 147 * z, b.y + 138 * z);
  await page.locator('.draft input[type=text]').fill(text);
  await page.keyboard.press('Enter');
}

async function addSignature(page: Page, info: TestInfo) {
  await toolButton(page, 'Sign').click();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Draw new' }).click();
  const b = (await page.locator('.drawpad-canvas').boundingBox())!;
  const pts = Array.from({ length: 20 }, (_, i) => ({ x: b.x + 20 + (i * (b.width - 40)) / 19, y: b.y + b.height * 0.5 + Math.sin(i / 2) * b.height * 0.25 }));
  await strokeAcross(page, info, pts);
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await sheet.getByRole('button', { name: /^Place/ }).first().click();
  await expect(page.locator('[data-item-id][data-kind="ink"]')).toHaveCount(1);
}

// The app can offer a share sheet where the browser supports it; these tests pin which path runs.
const noShare = (page: Page) => page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true }));

async function readPdf(bytes: Buffer) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
  const page = await doc.getPage(1);
  const items = (await page.getTextContent()).items as { str: string; transform: number[] }[];
  return { pages: doc.numPages, items };
}

async function save(page: Page) {
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const d = await dl;
  return { name: d.suggestedFilename(), bytes: await readFile((await d.path())!) };
}

test('saves a signed PDF with the text on the label baseline, twice', async ({ page }, info) => {
  await noShare(page);
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  await addSignature(page, info);

  const first = await save(page);
  expect(first.name).toBe('label-signed.pdf');
  const a = await readPdf(first.bytes);
  expect(a.pages).toBe(1);
  const label = a.items.find((i) => i.str.startsWith('Full name'))!;
  const typed = a.items.find((i) => i.str === 'Ada Obi')!;
  expect(Math.abs(typed.transform[5] - label.transform[5])).toBeLessThan(0.5);

  // Saving again, with no changes, must give the same result (the first export must not consume anything).
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  const second = await save(page);
  const b = await readPdf(second.bytes);
  const typed2 = b.items.find((i) => i.str === 'Ada Obi')!;
  expect(typed2.transform[4]).toBeCloseTo(typed.transform[4], 1);
  expect(typed2.transform[5]).toBeCloseTo(typed.transform[5], 1);
});

test('characters the font cannot draw are named before saving', async ({ page }, info) => {
  await noShare(page);
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada 😀');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const warn = page.getByRole('alertdialog');
  await expect(warn).toContainText("These characters can't be saved and will be left out");
  await expect(warn).toContainText('😀');

  // Go back saves nothing.
  await warn.getByRole('button', { name: 'Go back' }).click();
  await expect(warn).toHaveCount(0);

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save anyway' }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('label-edited.pdf');
  const pdf = await readPdf(await readFile((await d.path())!));
  expect(pdf.items.some((i) => i.str.includes('Ada'))).toBe(true);
  expect(pdf.items.some((i) => i.str.includes('😀'))).toBe(false);
});

test('a computer downloads directly even when the browser says it can share files', async ({ page }, info) => {
  test.skip(isTouch(info), 'phones get the share dialog');
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true }));
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  const saved = await save(page);
  expect(saved.name).toBe('label-edited.pdf');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('on a phone, Share and Download are offered; a cancelled share is not an error', async ({ page }, info) => {
  test.skip(!isTouch(info), 'computers download directly');
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: unknown[]; __abort: boolean };
    w.__shared = [];
    w.__abort = false;
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      value: async (data: { files: File[] }) => {
        w.__shared.push({ name: data.files[0].name, type: data.files[0].type, size: data.files[0].size });
        if (w.__abort) throw new DOMException('cancelled', 'AbortError');
      },
    });
  });
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('label-edited.pdf');

  await page.evaluate(() => ((window as unknown as { __abort: boolean }).__abort = true));
  await dlg.getByRole('button', { name: 'Share' }).click();
  await expect(dlg).toBeVisible(); // cancelled: still here, no error text
  await expect(dlg.getByRole('alert')).toHaveCount(0);

  await page.evaluate(() => ((window as unknown as { __abort: boolean }).__abort = false));
  await dlg.getByRole('button', { name: 'Share' }).click();
  await expect(dlg).toHaveCount(0);
  const shared = (await page.evaluate(() => (window as unknown as { __shared: { name: string; type: string; size: number }[] }).__shared));
  expect(shared.at(-1)).toMatchObject({ name: 'label-edited.pdf', type: 'application/pdf' });
  expect(shared.at(-1)!.size).toBeGreaterThan(500);
});

test('the page warns before closing only while there are unsaved changes', async ({ page }, info) => {
  await noShare(page);
  await openFixture(page, 'label.pdf');
  const prompts: string[] = [];
  page.on('dialog', (d) => {
    prompts.push(d.type());
    void d.dismiss();
  });
  const fires = () => page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(await fires()).toBe(false);
  await addName(page, info, 'Ada Obi');
  await expect.poll(fires).toBe(true);
  await save(page);
  await expect.poll(fires).toBe(false);
  await toolButton(page, 'Tick').click();
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  // Near the top: the page centre can be below the fold on a desktop viewport.
  await tapAt(page, info, b.x + b.width / 2, b.y + 250);
  await expect(page.locator('[data-item-id][data-kind="tick"]')).toHaveCount(1);
  await expect.poll(fires).toBe(true);
});

test('an emoji in a form field is named, then left out of the saved PDF', async ({ page }) => {
  await noShare(page);
  await openFixture(page, 'form.pdf');
  await page.getByLabel('fullName', { exact: true }).fill('Ada 😀 Obi');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alertdialog')).toContainText('😀');
  const dl = page.waitForEvent('download');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save anyway' }).click();
  const pdf = await readPdf(await readFile((await (await dl).path())!));
  expect(pdf.items.some((i) => i.str.includes('Obi'))).toBe(true);
});

test('a filled form field is saved in the font and size its input showed', async ({ page }) => {
  await noShare(page);
  await openFixture(page, 'form.pdf');
  const input = page.getByLabel('fullName', { exact: true });
  await input.fill('Ada Obi');
  await input.press('Tab');
  const shown = await input.evaluate((el) => {
    const s = getComputedStyle(el);
    return { px: parseFloat(s.fontSize), family: s.fontFamily, kerning: s.fontKerning };
  });
  expect(shown.family).toContain('Noto Sans');
  expect(shown.kerning).toBe('none');
  const z = (await page.locator('[data-page="0"]').boundingBox())!.width / A4_W;
  const saved = await save(page);
  const typed = (await readPdf(saved.bytes)).items.find((i) => i.str.includes('Ada'))!;
  expect(Math.abs(Math.hypot(typed.transform[0], typed.transform[1]) - shown.px / z)).toBeLessThanOrEqual(0.5);
});

// What the browser has fetched so far, as resource-timing entries.
const fetched = (page: Page) => page.evaluate(() => (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((e) => `${e.initiatorType} ${e.name}`));

test('Save still works when, after opening, the app files can no longer be fetched (a redeploy)', async ({ page }, info) => {
  await noShare(page);
  await openFixture(page, 'label.pdf');
  // The editor fetches the exporter and the font in the background as soon as it opens...
  await expect.poll(async () => {
    const f = await fetched(page);
    return f.some((u) => /assets\/export-[^/]*\.js/.test(u)) && f.some((u) => /^fetch .*NotoSans-Regular\.ttf/.test(u));
  }).toBe(true);
  // ...and whatever those pull in after them: wait until nothing new arrives.
  let last = -1;
  await expect.poll(async () => {
    const n = (await fetched(page)).length;
    const settled = n === last;
    last = n;
    return settled;
  }, { intervals: [500] }).toBe(true);
  // The old build's files are gone from the server.
  await page.route(/\/assets\/|\/fonts\//, (r) => r.abort());

  await toolButton(page, 'Tick').click();
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  await tapAt(page, info, b.x + b.width / 2, b.y + 250);
  await expect(page.locator('[data-item-id][data-kind="tick"]')).toHaveCount(1);
  const saved = await save(page);
  expect(saved.name).toBe('label-edited.pdf');
  expect(saved.bytes.length).toBeGreaterThan(500);
});

test('a font that failed to load when the editor opened is fetched again at save', async ({ page }, info) => {
  await noShare(page);
  let blocked = true;
  await page.route(/NotoSans-Regular\.ttf/, (r) => (blocked ? r.abort() : r.continue()));
  const failed = page.waitForEvent('requestfailed', (r) => /NotoSans-Regular\.ttf/.test(r.url()) && r.resourceType() === 'fetch');
  await openFixture(page, 'label.pdf');
  await failed;
  blocked = false;
  await toolButton(page, 'Tick').click();
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  await tapAt(page, info, b.x + b.width / 2, b.y + 250);
  const saved = await save(page);
  expect(saved.name).toBe('label-edited.pdf');
});

test('a second tap on Share while the share sheet is opening is ignored', async ({ page }, info) => {
  test.skip(!isTouch(info), 'computers download directly');
  await page.addInitScript(() => {
    const w = window as unknown as { __calls: number };
    w.__calls = 0;
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      value: async () => {
        w.__calls++;
        await new Promise((r) => setTimeout(r, 300));
      },
    });
  });
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dlg = page.getByRole('dialog');
  // Two taps in the same instant, before the app can re-render.
  await dlg.getByRole('button', { name: 'Share' }).evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect(dlg).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __calls: number }).__calls)).toBe(1);
  await expect(page.getByRole('alert')).toHaveCount(0);
});
