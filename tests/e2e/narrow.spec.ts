import { test, expect } from '@playwright/test';
import { drawAndPlaceSignature, isTouch, noShare, openFixture, toolButton } from './helpers';

// 375 px is the narrowest phone the app supports (iPhone SE / mini class).
test.use({ viewport: { width: 375, height: 667 } });

test('at 375 px wide: open, add text, sign and save, with no sideways page scroll', async ({ page }, info) => {
  await noShare(page);
  await openFixture(page, 'label.pdf');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await toolButton(page, 'Text').click();
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  const z = b.width / 595;
  const x = b.x + 147 * z, y = b.y + 138 * z;
  if (isTouch(info)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await page.locator('.draft input[type=text]').fill('Ada Obi');
  await page.keyboard.press('Enter');

  await drawAndPlaceSignature(page, info);
  await expect(page.locator('[data-item-id][data-kind="ink"]')).toHaveCount(1);

  // Every toolbar button must be reachable without the page itself scrolling sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await dl).suggestedFilename()).toBe('label-signed.pdf');
});
