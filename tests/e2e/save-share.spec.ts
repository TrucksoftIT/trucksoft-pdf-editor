import { readFile } from 'node:fs/promises';
import { test, expect, type Page, type TestInfo } from '@playwright/test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { isTouch, noShare, openFixture, pickTool } from './helpers';

// Save is a split button on computers (Save downloads, ▾ offers Download PDF and Share…) and opens a
// "Save or share" sheet on phones that can share files. navigator.share is stubbed here: each call is
// recorded with the file's bytes, and answers with the next outcome queued in window.__next.

const A4_W = 595;
type Outcome = 'ok' | 'abort' | 'notallowed' | 'fail' | 'slow';
interface Shared { count: number; name: string; type: string; title?: string; bytes: number[] }

async function stubShare(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shares: unknown[]; __next: string[] };
    w.__shares = [];
    w.__next = [];
    Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      value: async (data: { files: File[]; title?: string }) => {
        const f = data.files[0];
        w.__shares.push({ count: data.files.length, name: f.name, type: f.type, title: data.title, bytes: Array.from(new Uint8Array(await f.arrayBuffer())) });
        const next = w.__next.shift() ?? 'ok';
        if (next === 'abort') throw new DOMException('cancelled', 'AbortError');
        if (next === 'notallowed') throw new DOMException('Must be handling a user gesture', 'NotAllowedError');
        if (next === 'fail') throw new DOMException('could not share', 'DataError');
        if (next === 'slow') await new Promise((r) => setTimeout(r, 300));
      },
    });
  });
}

const queue = (page: Page, ...o: Outcome[]) => page.evaluate((o) => (window as unknown as { __next: string[] }).__next.push(...o), o);
const shares = (page: Page) => page.evaluate(() => (window as unknown as { __shares: Shared[] }).__shares);

async function addName(page: Page, info: TestInfo, text: string, enter = true) {
  await pickTool(page, 'Text');
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  const z = b.width / A4_W;
  const at = [b.x + 147 * z, b.y + 138 * z] as const;
  if (isTouch(info)) await page.touchscreen.tap(...at);
  else await page.mouse.click(...at);
  await page.locator('.draft input[type=text]').fill(text);
  if (enter) await page.keyboard.press('Enter');
}

async function pdfText(bytes: Uint8Array) {
  const doc = await pdfjs.getDocument({ data: bytes, useSystemFonts: true }).promise;
  return ((await (await doc.getPage(1)).getTextContent()).items as { str: string }[]).map((i) => i.str);
}

const saveBtn = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const moreBtn = (page: Page) => page.getByRole('button', { name: 'More save options' });
const menu = (page: Page) => page.getByRole('menu');
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Save or share' });

// The share route on either device: ▾ then Share… on a computer, Save then Share… on a phone.
async function chooseShare(page: Page, info: TestInfo) {
  if (isTouch(info)) {
    await saveBtn(page).click();
    await sheet(page).getByRole('button', { name: 'Share…' }).click();
  } else {
    await moreBtn(page).click();
    await menu(page).getByRole('menuitem', { name: 'Share…' }).click();
  }
}

async function expectSharedLabel(page: Page, text: string) {
  const s = (await shares(page)).at(-1)!;
  expect(s).toMatchObject({ count: 1, name: 'label-edited.pdf', type: 'application/pdf', title: 'label-edited.pdf' });
  expect(await pdfText(new Uint8Array(s.bytes))).toContain(text);
}

test.describe('computer', () => {
  test.skip(({ isMobile }) => isMobile, 'phones get the sheet instead of the menu');

  test('Save downloads directly; ▾ offers Download PDF, and no Share… where the browser cannot share files', async ({ page }, info) => {
    await noShare(page);
    await openFixture(page, 'label.pdf');
    await addName(page, info, 'Ada Obi');

    const dl = page.waitForEvent('download');
    await saveBtn(page).click();
    expect((await dl).suggestedFilename()).toBe('label-edited.pdf');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await expect(moreBtn(page)).toHaveAttribute('aria-haspopup', 'menu');
    await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'false');
    await moreBtn(page).click();
    await expect(moreBtn(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(menu(page).getByRole('menuitem')).toHaveText([/Download PDF/]);
    await expect(menu(page).getByRole('menuitem', { name: 'Share…' })).toHaveCount(0);

    // Download PDF in the menu downloads the same file.
    const dl2 = page.waitForEvent('download');
    await menu(page).getByRole('menuitem', { name: 'Download PDF' }).click();
    expect((await dl2).suggestedFilename()).toBe('label-edited.pdf');
    await expect(menu(page)).toHaveCount(0);
  });

  test('Share… appears where the browser can share files and shares the edited PDF', async ({ page }, info) => {
    await stubShare(page);
    await openFixture(page, 'label.pdf');
    await addName(page, info, 'Ada Obi');
    await moreBtn(page).click();
    await expect(menu(page).getByRole('menuitem')).toHaveText([/Download PDF/, /Share…/]);
    await menu(page).getByRole('menuitem', { name: 'Share…' }).click();
    await expect(page.locator('.modal-backdrop')).toHaveCount(0);
    await expectSharedLabel(page, 'Ada Obi');
    expect((await shares(page)).length).toBe(1);
    // Shared counts as saved: Close no longer asks.
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('[data-page="0"]')).toHaveCount(0);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
  });

  test('the ▾ menu works from the keyboard', async ({ page }) => {
    await stubShare(page);
    await openFixture(page, 'label.pdf');
    const more = moreBtn(page);
    const download = menu(page).getByRole('menuitem', { name: 'Download PDF' });
    const share = menu(page).getByRole('menuitem', { name: 'Share…' });

    await more.focus();
    await page.keyboard.press('Enter');
    await expect(download).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(share).toBeFocused();
    await page.keyboard.press('ArrowDown'); // wraps
    await expect(download).toBeFocused();
    await page.keyboard.press('ArrowUp'); // wraps back
    await expect(share).toBeFocused();
    await page.keyboard.press('Home');
    await expect(download).toBeFocused();
    await page.keyboard.press('End');
    await expect(share).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute('aria-expanded', 'false');

    // ArrowDown on ▾ opens on the first item, ArrowUp on the last; Space opens too.
    await page.keyboard.press('ArrowDown');
    await expect(download).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('ArrowUp');
    await expect(share).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Space');
    await expect(download).toBeFocused();

    // Tab closes the menu and moves on.
    await page.keyboard.press('Tab');
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();

    // A click elsewhere closes it.
    await more.click();
    await expect(menu(page)).toBeVisible();
    await page.locator('.file-name').click();
    await expect(menu(page)).toHaveCount(0);

    // Enter on an item chooses it.
    await more.focus();
    await page.keyboard.press('Enter');
    const dl = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    expect((await dl).suggestedFilename()).toBe('label-edited.pdf');
  });

  test('the Save tooltip names the shortcut', async ({ page }) => {
    await noShare(page);
    await openFixture(page, 'label.pdf');
    await expect(saveBtn(page)).toHaveAccessibleDescription(/^Download this PDF \((Ctrl\+S|⌘S)\)$/);
    await expect(moreBtn(page)).toHaveAccessibleDescription('Download or share');
  });

  test('Ctrl+S downloads, even from a text box still open, and the browser never opens its own save', async ({ page }, info) => {
    await noShare(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __unprevented: number };
      w.__unprevented = 0;
      // Checked after every listener has run.
      window.addEventListener('keydown', (e) => {
        if (e.key.toLowerCase() === 's' && (e.ctrlKey || e.metaKey)) setTimeout(() => !e.defaultPrevented && w.__unprevented++);
      }, true);
    });
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.type());
      void d.dismiss();
    });
    await openFixture(page, 'label.pdf');
    await addName(page, info, 'Ada Obi', false);
    await expect(page.locator('.draft input[type=text]')).toBeFocused();

    const dl = page.waitForEvent('download');
    await page.keyboard.press('ControlOrMeta+s');
    const d = await dl;
    expect(d.suggestedFilename()).toBe('label-edited.pdf');
    expect(await pdfText(new Uint8Array(await readFile((await d.path())!)))).toContain('Ada Obi');
    expect(dialogs).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __unprevented: number }).__unprevented)).toBe(0);

    // While a dialog is open the shortcut does nothing (and still keeps the browser's save away).
    let downloads = 0;
    page.on('download', () => downloads++);
    await pickTool(page, 'Tick');
    const b = (await page.locator('[data-page="0"]').boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + 250);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.keyboard.press('ControlOrMeta+s');
    await page.waitForTimeout(1000);
    expect(downloads).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __unprevented: number }).__unprevented)).toBe(0);
  });
});

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'computers get the split button');

  test('Save opens a "Save or share" sheet with Share first; Download downloads', async ({ page }, info) => {
    await stubShare(page);
    await openFixture(page, 'label.pdf');
    await addName(page, info, 'Ada Obi');
    await expect(moreBtn(page)).toHaveCount(0);
    await saveBtn(page).click();
    const s = sheet(page);
    await expect(s).toBeVisible();
    await expect(s).toHaveAttribute('aria-modal', 'true');
    await expect(s.getByRole('button')).toHaveText([/^Share…/, /^Download to this phone/, /^Cancel/]);
    await expect(s.getByRole('button', { name: 'Share…' })).toHaveAccessibleDescription('WhatsApp, email and more');

    // Cancel saves nothing.
    await s.getByRole('button', { name: 'Cancel' }).click();
    await expect(s).toHaveCount(0);
    expect(await shares(page)).toEqual([]);

    await saveBtn(page).click();
    const dl = page.waitForEvent('download');
    await sheet(page).getByRole('button', { name: 'Download to this phone' }).click();
    expect((await dl).suggestedFilename()).toBe('label-edited.pdf');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await shares(page)).toEqual([]);
  });

  test('Share… in the sheet shares the edited PDF', async ({ page }, info) => {
    await stubShare(page);
    await openFixture(page, 'label.pdf');
    await addName(page, info, 'Ada Obi');
    await chooseShare(page, info);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expectSharedLabel(page, 'Ada Obi');
  });

  test('where the browser cannot share files, Save downloads with no sheet', async ({ page }, info) => {
    await noShare(page);
    await openFixture(page, 'label.pdf');
    await addName(page, info, 'Ada Obi');
    const dl = page.waitForEvent('download');
    await saveBtn(page).click();
    expect((await dl).suggestedFilename()).toBe('label-edited.pdf');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a second tap on Share… while the share sheet is opening is ignored', async ({ page }, info) => {
    await stubShare(page);
    await openFixture(page, 'label.pdf');
    await addName(page, info, 'Ada Obi');
    await queue(page, 'slow');
    await saveBtn(page).click();
    // Two taps in the same instant, before the app can re-render.
    await sheet(page).getByRole('button', { name: 'Share…' }).evaluate((b: HTMLElement) => {
      b.click();
      b.click();
    });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.modal-backdrop')).toHaveCount(0);
    expect((await shares(page)).length).toBe(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

// Both devices.
test('when the tap has expired (NotAllowedError), "Your PDF is ready" offers Share again', async ({ page }, info) => {
  await stubShare(page);
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  await queue(page, 'notallowed', 'abort', 'slow');
  await chooseShare(page, info);
  const ready = page.getByRole('dialog').filter({ hasText: 'Your PDF is ready' });
  await expect(ready).toContainText('label-edited.pdf');
  await expect(ready.getByRole('alert')).toHaveCount(0);

  // A cancelled share from here keeps the dialog, with no error.
  await ready.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(ready).toBeVisible();
  await expect(ready.getByRole('alert')).toHaveCount(0);

  // Two taps at once still share once.
  await ready.getByRole('button', { name: 'Share', exact: true }).evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect(ready).toHaveCount(0);
  const all = await shares(page);
  expect(all.length).toBe(3);
  await expectSharedLabel(page, 'Ada Obi');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('[data-page="0"]')).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});

test('a cancelled share is quiet and leaves the PDF unsaved', async ({ page }, info) => {
  await stubShare(page);
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  await queue(page, 'abort');
  await chooseShare(page, info);
  await expect.poll(async () => (await shares(page)).length).toBe(1);
  await expect(page.locator('.modal-backdrop, .sheet-backdrop')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(saveBtn(page)).toBeEnabled();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Discard your changes?');
});

test('a share that fails offers the download instead', async ({ page }, info) => {
  await stubShare(page);
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada Obi');
  await queue(page, 'fail');
  await chooseShare(page, info);
  const dlg = page.getByRole('dialog').filter({ hasText: 'label-edited.pdf' });
  await expect(dlg.getByRole('alert')).toHaveText("Sharing didn't work. You can download the file instead.");
  const dl = page.waitForEvent('download');
  await dlg.getByRole('button', { name: 'Download', exact: true }).click();
  expect((await dl).suggestedFilename()).toBe('label-edited.pdf');
  await expect(dlg).toHaveCount(0);
});

test('characters the font cannot draw are named before sharing too', async ({ page }, info) => {
  await stubShare(page);
  await openFixture(page, 'label.pdf');
  await addName(page, info, 'Ada 😀');
  await chooseShare(page, info);
  const warn = page.getByRole('alertdialog');
  await expect(warn).toContainText("These characters can't be saved and will be left out");
  await expect(warn).toContainText('😀');
  await warn.getByRole('button', { name: 'Go back' }).click();
  await expect(warn).toHaveCount(0);
  expect(await shares(page)).toEqual([]);

  await chooseShare(page, info);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Save anyway' }).click();
  await expect.poll(async () => (await shares(page)).length).toBe(1);
  const text = await pdfText(new Uint8Array((await shares(page))[0].bytes));
  expect(text.some((t) => t.includes('Ada'))).toBe(true);
  expect(text.some((t) => t.includes('😀'))).toBe(false);
});
