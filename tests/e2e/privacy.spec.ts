import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { CSP } from '../../deploy/csp';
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
  page.on('worker', (w) => w.on('console', (m) => /content security policy|refused to/i.test(m.text()) && messages.push(`worker: ${m.text()}`)));
  page.on('pageerror', (e) => messages.push(e.message));
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return async () => [...messages, ...(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp))];
}

// URLs that left our origin (data: and blob: never leave the browser) or carried PDF bytes.
function offenders(seen: { url: string; hasPdfBytes: boolean }[], origin: string) {
  return seen
    .filter(({ url, hasPdfBytes }) => hasPdfBytes || !(url.startsWith('data:') || url.startsWith('blob:') || new URL(url).origin === origin))
    .map((r) => r.url);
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

  expect(seen.length).toBeGreaterThan(0);
  expect(offenders(seen, baseURL!)).toEqual([]);
  // The export chunk and the embedded font load in the background once the editor opens; prove they were fetched.
  // A chunk that never loaded cannot fail the same-origin check, so assert each one was fetched.
  for (const re of [/NotoSans-Regular\.ttf/, /pdf\.worker/, /assets\/export-[^/]*\.js/]) {
    expect(seen.map((r) => r.url).filter((u) => re.test(u)).length, String(re)).toBeGreaterThan(0);
  }
  expect(await violations()).toEqual([]);
});

test('opening a restricted PDF loads the qpdf WASM from our own origin only', async ({ page, context, baseURL }) => {
  const seen = recordRequests(context);
  const violations = await watchCsp(page);
  await openFixture(page, 'restricted.pdf');

  expect(seen.length).toBeGreaterThan(0);
  expect(offenders(seen, baseURL!)).toEqual([]);
  expect(seen.some((r) => /\.wasm(\?|$)/.test(r.url))).toBe(true);
  expect(await violations()).toEqual([]);
});

test('a PDF using a non-embedded standard font loads its glyph data from our own origin only', async ({ page, context, baseURL }) => {
  const seen = recordRequests(context);
  const violations = await watchCsp(page);
  await openFixture(page, 'dingbats.pdf');
  await expect.poll(() => seen.some((r) => /\/standard_fonts\/FoxitDingbats\.pfb/.test(r.url))).toBe(true);

  expect(offenders(seen, baseURL!)).toEqual([]);
  expect(await violations()).toEqual([]);
});

test('the app is served with the documented Content-Security-Policy and cannot be framed', async ({ page }) => {
  const res = await page.goto('/');
  // Exact match: a stale preview server or build with an older policy must fail here.
  expect(res!.headers()['content-security-policy']).toBe(CSP);
});

// Negative control: proves the recorder and the violation watcher can actually fail. Without it, a
// broken watcher would make the two tests above pass forever.
const probe = () => {
  // The worker reports its own violations back: a listener cannot be injected into pdf.js's worker.
  const src = "addEventListener('securitypolicyviolation', (e) => postMessage('csp ' + e.violatedDirective)); fetch('https://example.invalid/w').catch(() => {})";
  const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  w.onmessage = (e) => (window as unknown as { __csp: string[] }).__csp.push(`worker ${e.data}`);
  const img = new Image();
  img.src = 'https://example.invalid/i.png';
  document.body.append(img);
  navigator.sendBeacon('https://example.invalid/b', 'x');
};

test('control: with the CSP on, a page image, a beacon and a worker fetch to another origin are all flagged', async ({ page }) => {
  const violations = await watchCsp(page);
  await page.goto('/');
  await page.evaluate(probe);
  await expect.poll(async () => (await violations()).join('\n')).toMatch(/img-src/);
  await expect.poll(async () => (await violations()).join('\n')).toMatch(/connect-src/);
  await expect.poll(async () => (await violations()).join('\n')).toMatch(/worker csp connect-src/);
});

test('control: with the CSP off, the request recorder itself catches the same three leaks', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ bypassCSP: true });
  const seen = recordRequests(context);
  const page = await context.newPage();
  await page.goto('/');
  await page.evaluate(probe);
  await expect.poll(() => offenders(seen, baseURL!).join(' ')).toMatch(/example\.invalid\/i\.png/);
  await expect.poll(() => offenders(seen, baseURL!).join(' ')).toMatch(/example\.invalid\/w/);
  await expect.poll(() => offenders(seen, baseURL!).join(' ')).toMatch(/example\.invalid\/b/);
  await context.close();
});
