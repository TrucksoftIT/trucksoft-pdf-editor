import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { isTouch, noShare, pickTool } from './helpers';

const A4_W = 595;

// Resolves once the worker has installed (so every build file is precached) and controls this page.
async function serviceWorkerReady(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test('the manifest is linked and describes an installable app', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  expect(href).toBe('/manifest.webmanifest');
  const m = await (await request.get(href!)).json();
  expect(m).toMatchObject({
    name: 'TruckSoft PDF Editor',
    short_name: 'PDF Editor',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#1170B8',
    background_color: '#eceef1',
  });
  const icons = m.icons as { src: string; sizes: string; purpose?: string }[];
  expect(icons.some((i) => i.sizes === '192x192' && !i.purpose)).toBe(true);
  expect(icons.some((i) => i.sizes === '512x512' && !i.purpose)).toBe(true);
  expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
  for (const i of icons) expect((await request.get(i.src)).ok(), i.src).toBe(true);
  // Offered under "Open with" for PDFs once installed on a computer, each in a window of its own.
  expect(m.file_handlers).toEqual([{ action: '/', accept: { 'application/pdf': ['.pdf'] } }]);
  expect(m.launch_handler).toEqual({ client_mode: 'navigate-new' });
  // Listed under Share on Android once installed; the service worker answers the POST (share-target.spec.ts).
  expect(m.share_target).toEqual({
    action: '/share-target',
    method: 'POST',
    enctype: 'multipart/form-data',
    params: { files: [{ name: 'file', accept: ['application/pdf', '.pdf'] }] },
  });
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveCount(1);
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#1170B8');
});

test('the service worker registers, controls the page, and is served from our own origin', async ({ page, baseURL }) => {
  await page.goto('/');
  await serviceWorkerReady(page);
  const script = await page.evaluate(() => navigator.serviceWorker.controller!.scriptURL);
  expect(new URL(script).origin).toBe(baseURL);
  await expect(page.getByText('Ready to work offline.')).toBeVisible();
});

// A deploy changes sw.js. The preview server stands in for it: with the e2e-next-sw cookie it serves the
// same worker plus a few bytes that answer "which" (vite.config.ts, preview only). Playwright cannot route
// the browser's own worker update check, hence the cookie. The new worker must wait for the person's
// Reload, then take over the page after it.
test('a new version waits for Reload, then takes over the page', async ({ page, context, baseURL }) => {
  await page.goto('/');
  await serviceWorkerReady(page);
  // A later visit, as when a person opens the app after a deploy: the page starts already controlled.
  await page.reload();
  await serviceWorkerReady(page);
  await context.addCookies([{ name: 'e2e-next-sw', value: '1', url: baseURL! }]);
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  await expect(page.getByText('A new version is ready.')).toBeVisible();
  // Still the old page, never reloaded by itself.
  await page.evaluate(() => ((window as unknown as { __old: boolean }).__old = true));
  expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())!.waiting)).toBe(true);

  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(async () => {
    expect(await page.evaluate(() => (window as unknown as { __old?: boolean }).__old)).toBeUndefined();
  }).toPass();
  const which = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    return new Promise<string>((resolve) => {
      navigator.serviceWorker.addEventListener('message', (e) => resolve(String(e.data)));
      navigator.serviceWorker.controller!.postMessage('which');
    });
  });
  expect(which).toBe('next');
  await expect(page.getByText('A new version is ready.')).toHaveCount(0);
});

test('after the first visit, the app reloads, opens a PDF, edits and saves with no network', async ({ page, context, baseURL }, info: TestInfo) => {
  const foreign: string[] = [];
  context.on('request', (r) => {
    const u = r.url();
    if (!(u.startsWith('data:') || u.startsWith('blob:') || new URL(u).origin === baseURL)) foreign.push(u);
  });
  await noShare(page);
  await page.goto('/');
  await serviceWorkerReady(page);

  await context.setOffline(true);
  await page.reload();
  await page.locator('input[type=file]').setInputFiles('tests/fixtures/label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();

  await pickTool(page, 'Text');
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  const z = b.width / A4_W;
  const [x, y] = [b.x + 147 * z, b.y + 138 * z];
  if (isTouch(info)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await page.locator('.draft input[type=text]').fill('Offline Ada');
  await page.keyboard.press('Enter');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('label-edited.pdf');
  expect(foreign).toEqual([]);
});
