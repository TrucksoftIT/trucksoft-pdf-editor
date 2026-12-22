import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { isTouch } from './helpers';

// "Open with" on a computer: the browser starts the installed app and hands the PDF over through
// window.launchQueue. Playwright cannot do the operating-system half, so this stands in for the browser:
// it records the app's consumer and calls it the way Chrome and Edge do.
test.beforeEach(({}, info) => test.skip(isTouch(info), 'file handling is for installed apps on computers'));

async function fakeLaunchQueue(page: Page) {
  await page.addInitScript(() => {
    let consumer: ((p: unknown) => void) | null = null;
    const pending: unknown[] = [];
    // Chrome already has a real, read-only launchQueue (empty outside an installed app); shadow it.
    Object.defineProperty(window, 'launchQueue', {
      configurable: true,
      value: { setConsumer: (c: (p: unknown) => void) => { consumer = c; pending.splice(0).forEach(c); } },
    });
    (window as unknown as { __launch: (p: unknown) => void }).__launch = (p) => (consumer ? consumer(p) : pending.push(p));
  });
}

async function launchWith(page: Page, fixture: string | null) {
  const b64 = fixture ? (await readFile(`tests/fixtures/${fixture}`)).toString('base64') : null;
  await page.evaluate(
    ([data, name]) => {
      const files = data
        ? [{ kind: 'file', getFile: async () => new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name!, { type: 'application/pdf' }) }]
        : [];
      (window as unknown as { __launch: (p: unknown) => void }).__launch({ files });
    },
    [b64, fixture] as const,
  );
}

test('a PDF opened with the app from the computer opens in the editor', async ({ page }) => {
  await fakeLaunchQueue(page);
  await page.goto('/');
  await launchWith(page, 'label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await expect(page.locator('.file-name')).toHaveText('label.pdf');
});

test('a digitally signed PDF opened from the computer still gets its warning first', async ({ page }) => {
  await fakeLaunchQueue(page);
  await page.goto('/');
  await launchWith(page, 'signed.pdf');
  await expect(page.getByRole('alertdialog')).toContainText('digital signature');
  await expect(page.locator('[data-page="0"]')).toHaveCount(0);
});

test('starting the app from its icon, with no file, shows the home page', async ({ page }) => {
  await fakeLaunchQueue(page);
  await page.goto('/');
  await launchWith(page, null);
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
});
