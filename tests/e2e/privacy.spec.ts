import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { drawAndPlaceSignature, isTouch, noShare, openFixture, strokeAcross, toolButton } from './helpers';

const A4_W = 595;

// Every request the app makes, from pages and from workers (pdf.js worker, qpdf), as a URL + body check.
function recordRequests(context: BrowserContext) {
  const seen: { url: string; hasPdfBytes: boolean }[] = [];
  context.on('request', (r) => {
    const body = r.postDataBuffer();
    seen.push({ url: r.url(), hasPdfBytes: !!body && body.includes(Buffer.from('%PDF')) });
  });
  return seen;
}

// A CSP violation is a blocked request or script the app tried to make: it must never happen.
async function watchCsp(page: Page) {
  const messages: string[] = [];
  page.on('console', (m) => {
    if (/content security policy|refused to/i.test(m.text())) messages.push(m.text());
  });
  page.on('pageerror', (e) => messages.push(e.message));
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return async () => [...messages, ...(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp))];
}

function expectOwnOriginOnly(seen: { url: string; hasPdfBytes: boolean }[], origin: string) {
  expect(seen.length).toBeGreaterThan(0);
  for (const { url, hasPdfBytes } of seen) {
    if (url.startsWith('data:') || url.startsWith('blob:')) continue;
    expect(new URL(url).origin, url).toBe(origin);
    expect(hasPdfBytes, `${url} carried PDF bytes`).toBe(false);
  }
}

test('a full session (open, edit, both signature kinds, pen, marker, eraser, save) talks to nothing but our own origin', async ({ page, context, baseURL }, info) => {
  const seen = recordRequests(context);
  const violations = await watchCsp(page);
  await noShare(page);
  // Tall enough that the whole page is on screen: the test taps and drags in page coordinates.
  if (!isTouch(info)) await page.setViewportSize({ width: 1280, height: 2000 });

  await openFixture(page, 'form.pdf');
  await page.getByLabel('fullName').fill('Ada Obi');
  await page.getByLabel('fullName').press('Tab');

  // Re-measured per use: placing items and closing sheets can scroll the page.
  const pts = async (list: [number, number][]) => {
    const box = (await page.locator('[data-page="0"]').boundingBox())!;
    const z = box.width / A4_W;
    return list.map(([x, y]) => ({ x: box.x + x * z, y: box.y + y * z }));
  };

  await toolButton(page, 'Text').click();
  const [t] = await pts([[300, 620]]);
  if (isTouch(info)) await page.touchscreen.tap(t.x, t.y);
  else await page.mouse.click(t.x, t.y);
  await page.locator('.draft input[type=text]').fill('Lagos');
  await page.keyboard.press('Enter');

  await drawAndPlaceSignature(page, info);

  await toolButton(page, 'Sign').click();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Upload photo' }).click();
  await sheet.locator('input[type=file]').setInputFiles('tests/fixtures/sig-photo.jpg');
  await expect(sheet.locator('img.sig-preview')).toBeVisible();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await sheet.getByRole('button', { name: 'Place Signature' }).first().click();
  await expect(page.locator('[data-item-id][data-kind="image"]')).toHaveCount(1);

  const drag = async (y: number) => strokeAcross(page, info, await pts(Array.from({ length: 12 }, (_, i): [number, number] => [100 + i * 18, y])));
  await toolButton(page, 'Pen').click();
  await drag(700);
  await toolButton(page, 'Marker').click();
  await drag(740);
  await expect(page.locator('[data-item-id][data-kind="stroke"]')).toHaveCount(2);
  await toolButton(page, 'Eraser').click();
  await strokeAcross(page, info, await pts(Array.from({ length: 12 }, (_, i): [number, number] => [150, 680 + i * 7])));
  await expect(page.locator('[data-item-id][data-kind="stroke"]')).toHaveCount(0);

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await dl).suggestedFilename()).toBe('form-signed.pdf');

  expectOwnOriginOnly(seen, baseURL!);
  // The export chunk and the embedded font load lazily at save time; prove they were exercised.
  expect(seen.some((r) => /NotoSans-Regular\.ttf/.test(r.url))).toBe(true);
  expect(seen.some((r) => /pdf\.worker/.test(r.url))).toBe(true);
  expect(await violations()).toEqual([]);
});

test('opening a restricted PDF loads the qpdf WASM from our own origin only', async ({ page, context, baseURL }) => {
  const seen = recordRequests(context);
  const violations = await watchCsp(page);
  await openFixture(page, 'restricted.pdf');

  expectOwnOriginOnly(seen, baseURL!);
  expect(seen.some((r) => /\.wasm(\?|$)/.test(r.url))).toBe(true);
  expect(await violations()).toEqual([]);
});

test('the app is served with the documented Content-Security-Policy and cannot be framed', async ({ page }) => {
  const res = await page.goto('/');
  const csp = res!.headers()['content-security-policy'];
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
});
