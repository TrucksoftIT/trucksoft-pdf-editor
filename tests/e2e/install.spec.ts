import { test, expect, devices, type Page } from '@playwright/test';

// The Install app button. Chrome decides on its own when a site is installable, so these tests fire a
// synthetic beforeinstallprompt (with stubbed prompt() and userChoice) and keep any real one away.
const button = (page: Page) => page.getByRole('button', { name: 'Install app' });

type Win = Window & { __prompts: number; __choose: (outcome: 'accepted' | 'dismissed') => void; __prevented: boolean };

async function noRealPrompt(page: Page) {
  await page.addInitScript(() => {
    // Registered before the app's listener, so a real event from Chrome never reaches it.
    window.addEventListener('beforeinstallprompt', (e) => {
      if (!(e as Event & { synthetic?: boolean }).synthetic) e.stopImmediatePropagation();
    });
  });
}

async function firePrompt(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as Win;
    w.__prompts = 0;
    const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>;
    e.synthetic = true;
    e.prompt = async () => void w.__prompts++;
    e.userChoice = new Promise((resolve) => (w.__choose = (outcome) => resolve({ outcome, platform: '' })));
    window.dispatchEvent(e);
    w.__prevented = e.defaultPrevented;
  });
}

test('with no install prompt from the browser there is no button', async ({ page }) => {
  await noRealPrompt(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
  await expect(button(page)).toHaveCount(0);
});

test('the browser install prompt shows the button; it prompts once and goes after appinstalled', async ({ page }) => {
  await noRealPrompt(page);
  await page.goto('/');
  await firePrompt(page);
  await expect(button(page)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Win).__prevented)).toBe(true);
  await expect(button(page)).toHaveAccessibleDescription('Install PDF Editor on this device');

  await button(page).click();
  await button(page).click(); // still deciding: a second tap must not prompt again
  expect(await page.evaluate(() => (window as unknown as Win).__prompts)).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(button(page)).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Win).__choose('accepted'));
  await expect(button(page)).toHaveCount(0);
});

test('a dismissed prompt uses up the event, so the button goes', async ({ page }) => {
  await noRealPrompt(page);
  await page.goto('/');
  await firePrompt(page);
  await button(page).click();
  await page.evaluate(() => (window as unknown as Win).__choose('dismissed'));
  await expect(button(page)).toHaveCount(0);
});

test('inside the installed app there is no button, even with a prompt event', async ({ page }) => {
  await noRealPrompt(page);
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    const standalone = (media: string) =>
      ({ matches: true, media, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as unknown as MediaQueryList;
    window.matchMedia = (q: string) => (q.includes('display-mode: standalone') ? standalone(q) : real(q));
  });
  await page.goto('/');
  await firePrompt(page);
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
  await expect(button(page)).toHaveCount(0);
});

test('on an iPhone the button shows the Add to Home Screen steps', async ({ browser }) => {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  await page.goto('/');
  await button(page).click();
  const dialog = page.getByRole('dialog', { name: 'Install PDF Editor' });
  await expect(dialog).toContainText('Tap the Share button, then Add to Home Screen.');
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(button(page)).toBeFocused();
  await context.close();
});

test('an iPad that presents itself as a Mac gets the iPhone steps too', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' });
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 });
  });
  await page.goto('/');
  await button(page).click();
  await expect(page.getByRole('dialog')).toContainText('Add to Home Screen');
  await context.close();
});

test('in Safari on a Mac the button shows the Add to Dock steps, and Escape closes them', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' });
    Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 0 });
  });
  await page.goto('/');
  await button(page).click();
  await expect(page.getByRole('dialog')).toContainText('In the menu bar choose File, then Add to Dock.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await context.close();
});

test('Firefox gets no button', async ({ browser }) => {
  const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0' });
  const page = await context.newPage();
  await noRealPrompt(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  await context.close();
});

test('at 375 px wide the button fits with no sideways scroll', async ({ page }) => {
  await noRealPrompt(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await firePrompt(page);
  await expect(button(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
