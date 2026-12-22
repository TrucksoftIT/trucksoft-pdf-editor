import { readFile } from 'node:fs/promises';
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { isTouch, noShare, pickTool } from './helpers';

const A4_W = 595;

const recent = (page: Page) => page.getByRole('region', { name: 'Recent' });
const tiles = (page: Page) => recent(page).locator('.recent-item');
const theSwitch = (page: Page) => page.getByRole('switch', { name: 'Remember recent PDFs on this device' });
const tile = (page: Page, name: string) => recent(page).getByRole('button', { name: new RegExp(`^${name.replace(/\./g, '\\.')}`) });

async function turnOn(page: Page) {
  await page.goto('/');
  await theSwitch(page).click();
  await expect(theSwitch(page)).toHaveAttribute('aria-checked', 'true');
  await expect(recent(page).getByText('PDFs you open will appear here.')).toBeVisible();
}

type Upload = string | { name: string; mimeType: string; buffer: Buffer };
async function openPdf(page: Page, file: Upload) {
  await page.locator('#pdf-file').setInputFiles(typeof file === 'string' ? `tests/fixtures/${file}` : file);
  await expect(page.locator('[data-page="0"]')).toBeVisible();
}

async function closeToHome(page: Page) {
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Open a PDF', level: 1 })).toBeVisible();
}

async function tapAt(page: Page, info: TestInfo, x: number, y: number) {
  if (isTouch(info)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

// Types next to "Full name:" on label.pdf, as save.spec.ts does.
async function addName(page: Page, info: TestInfo, text: string) {
  await pickTool(page, 'Text');
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  const z = b.width / A4_W;
  await tapAt(page, info, b.x + 147 * z, b.y + 138 * z);
  await page.locator('.draft input[type=text]').fill(text);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-item-id][data-kind="text"]')).toHaveCount(1);
}

// What IndexedDB holds for Recent PDFs, read straight from the browser. null: the database was never
// even created. Never creates it itself (indexedDB.open would).
const kept = (page: Page) =>
  page.evaluate(async () => {
    if (!(await indexedDB.databases()).some((d) => d.name === 'ts-pdf-editor')) return null;
    return new Promise<{ fileName: string; items: number; texts: string[]; unsaved: boolean; thumb: boolean }[]>((resolve, reject) => {
      const req = indexedDB.open('ts-pdf-editor');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('recents')) {
          d.close();
          resolve([]);
          return;
        }
        const all = d.transaction('recents').objectStore('recents').getAll();
        all.onsuccess = () => {
          d.close();
          resolve(
            all.result.map((e) => ({
              fileName: e.fileName,
              items: e.state.items.length,
              texts: e.state.items.filter((i: { kind: string }) => i.kind === 'text').map((i: { text: string }) => i.text),
              unsaved: e.unsaved,
              thumb: e.thumb instanceof Blob && e.thumb.size > 0,
            })),
          );
        };
      };
    });
  });

async function pdfText(bytes: Buffer) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
  const items = (await (await doc.getPage(1)).getTextContent()).items as { str: string }[];
  return items.map((i) => i.str).join(' ');
}

async function makePdf(label: string) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 500]);
  page.drawText(label, { x: 40, y: 400, size: 32, font: await doc.embedFont(StandardFonts.Helvetica) });
  return { name: `${label}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

test('the switch is off by default, and nothing is kept', async ({ page }) => {
  await page.goto('/');
  await expect(theSwitch(page)).toHaveAttribute('aria-checked', 'false');
  await expect(recent(page).getByText('Off by default. Anyone using this browser can see and open them.')).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);
  await expect(recent(page).getByText('PDFs you open will appear here.')).toHaveCount(0);
  await expect(recent(page).getByRole('button', { name: 'Clear all' })).toHaveCount(0);
  // The privacy line in the footer stays true.
  await expect(page.getByText('Files and signatures stay on this device.')).toBeVisible();
});

test('switched off, opening and editing PDFs stores nothing at all', async ({ page }, info) => {
  await page.goto('/');
  await openPdf(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  // Well past the save delay, and through a hide, which saves at once when switched on.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(1500);
  const stored = await kept(page);
  expect(stored === null || stored.length === 0).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('pdfedit.recents'))).toBeNull();
});

test('edits never saved come back from the Recent tile after a reload, and Save clears "Not saved yet"', async ({ page }, info) => {
  await noShare(page);
  await turnOn(page);
  await openPdf(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  // The edit reaches IndexedDB shortly after the last change (what a phone killing the tab would keep).
  await expect.poll(async () => (await kept(page))?.[0]).toMatchObject({ fileName: 'label.pdf', texts: ['Ada Obi'], unsaved: true, thumb: true });

  // The page has unsaved edits, so it asks before unloading: say yes, as a person leaving would.
  page.on('dialog', (d) => void d.accept());
  await page.reload();
  await expect(tiles(page)).toHaveCount(1);
  const t = tile(page, 'label.pdf');
  await expect(t).toContainText('label.pdf');
  await expect(t).toContainText(/Edited today, \d\d:\d\d/);
  await expect(t).toContainText('Not saved yet');
  const img = t.locator('img');
  await expect(img).toBeVisible();
  expect(await img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 100)).toBe(true);

  await t.click();
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await expect(page.locator('.file-name')).toHaveText('label.pdf');
  await expect(page.locator('[data-item-id][data-kind="text"]')).toHaveCount(1);
  await expect(page.locator('[data-item-id][data-kind="text"]')).toContainText('Ada Obi');
  // Restored, never saved: Close still asks.
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: 'Discard your changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('label-edited.pdf');
  expect(await pdfText(await readFile((await d.path())!))).toContain('Ada Obi');

  // Saved, so Close goes straight home, and the tile has caught up.
  await closeToHome(page);
  await expect(tile(page, 'label.pdf')).not.toContainText('Not saved yet');
  await expect(tile(page, 'label.pdf')).toContainText(/Edited today/);
  expect((await kept(page))![0]).toMatchObject({ texts: ['Ada Obi'], unsaved: false });
});

test('Discard puts the kept copy back as it was, so the tile does not bring the edits back', async ({ page }, info) => {
  await turnOn(page);
  await openPdf(page, 'label.pdf');
  await addName(page, info, 'Throw away');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(tiles(page)).toHaveCount(1);
  await expect(tile(page, 'label.pdf')).not.toContainText('Not saved yet');
  await tile(page, 'label.pdf').click();
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await expect(page.locator('[data-item-id]')).toHaveCount(0);
});

test('only the last 5 PDFs are kept: a sixth pushes out the oldest', async ({ page }) => {
  await turnOn(page);
  for (let i = 1; i <= 6; i++) {
    await openPdf(page, await makePdf(`Doc ${i}`));
    await closeToHome(page);
  }
  await expect(tiles(page)).toHaveCount(5);
  const names = await recent(page).locator('.recent-name').allTextContents();
  expect(names).toEqual(['Doc 6.pdf', 'Doc 5.pdf', 'Doc 4.pdf', 'Doc 3.pdf', 'Doc 2.pdf']);
  expect((await kept(page))!.map((k) => k.fileName).sort()).toEqual(['Doc 2.pdf', 'Doc 3.pdf', 'Doc 4.pdf', 'Doc 5.pdf', 'Doc 6.pdf']);
});

test('the same PDF opened again keeps one tile and moves it to the front', async ({ page }) => {
  await turnOn(page);
  await openPdf(page, 'label.pdf');
  await closeToHome(page);
  await openPdf(page, 'form.pdf');
  await closeToHome(page);
  await openPdf(page, 'label.pdf');
  await closeToHome(page);
  await expect(recent(page).locator('.recent-name')).toHaveText(['label.pdf', 'form.pdf']);
});

test('Remove takes one PDF off, Clear all asks and then takes them all', async ({ page }) => {
  await turnOn(page);
  for (const f of ['label.pdf', 'form.pdf', 'mixed.pdf']) {
    await openPdf(page, f);
    await closeToHome(page);
  }
  await expect(tiles(page)).toHaveCount(3);
  await recent(page).getByRole('button', { name: 'Remove form.pdf from recent' }).click();
  await expect(recent(page).locator('.recent-name')).toHaveText(['mixed.pdf', 'label.pdf']);
  await expect.poll(async () => (await kept(page))!.map((k) => k.fileName).sort()).toEqual(['label.pdf', 'mixed.pdf']);

  await recent(page).getByRole('button', { name: 'Clear all' }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('Delete the 2 recent PDFs kept on this device?');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(tiles(page)).toHaveCount(2);
  await recent(page).getByRole('button', { name: 'Clear all' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(tiles(page)).toHaveCount(0);
  await expect(recent(page).getByText('PDFs you open will appear here.')).toBeVisible();
  await expect.poll(async () => (await kept(page))!.length).toBe(0);
  // Still switched on.
  await expect(theSwitch(page)).toHaveAttribute('aria-checked', 'true');
});

test('turning the switch off asks first, then deletes every kept PDF', async ({ page }) => {
  await turnOn(page);
  await openPdf(page, 'label.pdf');
  await closeToHome(page);
  await openPdf(page, 'form.pdf');
  await closeToHome(page);
  await expect(tiles(page)).toHaveCount(2);

  await theSwitch(page).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('Turn off and delete the 2 recent PDFs kept on this device?');
  await expect(ask.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(theSwitch(page)).toHaveAttribute('aria-checked', 'true');
  await expect(tiles(page)).toHaveCount(2);

  await theSwitch(page).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn off and delete' }).click();
  await expect(theSwitch(page)).toHaveAttribute('aria-checked', 'false');
  await expect(tiles(page)).toHaveCount(0);
  await expect.poll(async () => (await kept(page))!.length).toBe(0);

  await page.reload();
  await expect(theSwitch(page)).toHaveAttribute('aria-checked', 'false');
  await expect(tiles(page)).toHaveCount(0);
  expect((await kept(page))!.length).toBe(0);
  // Turning it back on starts empty: nothing came back.
  await theSwitch(page).click();
  await expect(recent(page).getByText('PDFs you open will appear here.')).toBeVisible();
});

test('with nothing kept, turning the switch off needs no question', async ({ page }) => {
  await turnOn(page);
  await theSwitch(page).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(theSwitch(page)).toHaveAttribute('aria-checked', 'false');
});

test('a digitally signed PDF reopened from its tile still gets its warning first', async ({ page }) => {
  await turnOn(page);
  await page.locator('#pdf-file').setInputFiles('tests/fixtures/signed.pdf');
  await expect(page.getByRole('alertdialog')).toContainText('digital signature');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await closeToHome(page);

  await tile(page, 'signed.pdf').click();
  await expect(page.getByRole('alertdialog')).toContainText('digital signature');
  await expect(page.locator('[data-page="0"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-page="0"]')).toBeVisible();
});

test('a signed PDF cancelled at its warning is not kept', async ({ page }) => {
  await turnOn(page);
  await page.locator('#pdf-file').setInputFiles('tests/fixtures/signed.pdf');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(recent(page).getByText('PDFs you open will appear here.')).toBeVisible();
  expect(await kept(page)).toEqual([]);
});

test('at 375 x 667 five tiles scroll in their own row and the page never scrolls sideways', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await turnOn(page);
  for (let i = 1; i <= 5; i++) {
    await openPdf(page, await makePdf(`A rather long file name number ${i}`));
    await closeToHome(page);
  }
  await expect(tiles(page)).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const list = recent(page).locator('.recent-list');
  expect(await list.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  // One row, every target at least 44 px.
  const ys = await tiles(page).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
  expect(new Set(ys).size).toBe(1);
  // Phone-sized targets: the remove button is 44 px on a touch screen (36 px with a mouse), and the 32 px
  // switch track answers taps 6 px beyond its edge.
  const remove = (await recent(page).getByRole('button', { name: /^Remove/ }).first().boundingBox())!;
  expect(Math.min(remove.width, remove.height)).toBeGreaterThanOrEqual(isTouch(info) ? 44 : 36);
  const sw = (await theSwitch(page).boundingBox())!;
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role=switch]') !== null, [sw.x + sw.width / 2, sw.y - 5])).toBe(true);
  expect(sw.height + 12).toBeGreaterThanOrEqual(44);
  // Long names are cut with an ellipsis, not wrapped or overflowing.
  const name = recent(page).locator('.recent-name').first();
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis')).toBe(true);
});
