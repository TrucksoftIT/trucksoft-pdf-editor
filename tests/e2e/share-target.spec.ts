import { test, expect, type Page } from '@playwright/test';
import { SHARE_INBOX_CACHE, SHARE_INBOX_KEY, SHARE_TARGET_PATH } from '../../src/lib/shareInbox';

// "Share to PDF Editor" on Android: the installed app's Web Share Target makes Chrome POST the shared PDF
// to /share-target as a multipart form, and the service worker answers it. Playwright cannot do the Android
// half, so this stands in for Chrome: a real multipart form POST, submitted once the worker controls the page.

async function serviceWorkerReady(page: Page) {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

// Submits the same form Chrome builds from the manifest's share_target (one file field named "file").
// Resolves once the browser has left the current page, so callers can then look at what loaded.
async function share(page: Page, fixture: string | null) {
  await page.evaluate((action) => {
    (window as unknown as { __beforeShare: boolean }).__beforeShare = true;
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = action;
    form.enctype = 'multipart/form-data';
    const input = document.createElement('input');
    input.type = 'file';
    input.name = 'file';
    input.id = 'share-input';
    form.append(input);
    document.body.append(form);
  }, SHARE_TARGET_PATH);
  if (fixture) await page.locator('#share-input').setInputFiles(`tests/fixtures/${fixture}`);
  await page.evaluate(() => (document.getElementById('share-input')!.closest('form') as HTMLFormElement).submit());
  await expect(async () => {
    expect(await page.evaluate(() => (window as unknown as { __beforeShare?: boolean }).__beforeShare)).toBeUndefined();
  }).toPass();
}

const inboxHolds = (page: Page) =>
  page.evaluate(async ([name, key]) => (await caches.has(name)) || !!(await caches.match(key, { cacheName: name })), [SHARE_INBOX_CACHE, SHARE_INBOX_KEY] as const);

test('a PDF shared from another app opens in the editor, and the inbox is emptied', async ({ page, baseURL }) => {
  await serviceWorkerReady(page);
  await share(page, 'label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await expect(page.locator('.file-name')).toHaveText('label.pdf');
  expect(page.url()).toBe(`${baseURL}/`);
  await expect.poll(() => inboxHolds(page)).toBe(false);
});

test('a digitally signed PDF shared from another app still gets its warning first', async ({ page }) => {
  await serviceWorkerReady(page);
  await share(page, 'signed.pdf');
  await expect(page.getByRole('alertdialog')).toContainText('digital signature');
  await expect(page.locator('[data-page="0"]')).toHaveCount(0);
  await expect.poll(() => inboxHolds(page)).toBe(false);
});

test('sharing works with no network once the app is installed', async ({ page, context, baseURL }) => {
  await serviceWorkerReady(page);
  await context.setOffline(true);
  await share(page, 'label.pdf');
  await expect(page.locator('.file-name')).toHaveText('label.pdf');
  expect(page.url()).toBe(`${baseURL}/`);
});

test('a share with no file in it lands on the home page without an error', async ({ page, baseURL }) => {
  await serviceWorkerReady(page);
  await share(page, null);
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
  expect(page.url()).toBe(`${baseURL}/`);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await inboxHolds(page)).toBe(false);
});

test('a file left in the inbox by an earlier session is deleted on start and not opened', async ({ page }) => {
  await serviceWorkerReady(page);
  await page.evaluate(async ([name, key]) => {
    const pdf = await (await fetch('/favicon.svg')).blob(); // any bytes: it must never be opened
    await (await caches.open(name)).put(key, new Response(pdf));
  }, [SHARE_INBOX_CACHE, SHARE_INBOX_KEY] as const);
  expect(await inboxHolds(page)).toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
  await expect.poll(() => inboxHolds(page)).toBe(false);
  await expect(page.locator('[data-page="0"]')).toHaveCount(0);
});
