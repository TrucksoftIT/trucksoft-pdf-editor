import { expect, type Page, type TestInfo } from '@playwright/test';

export async function openFixture(page: Page, name: string) {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles(`tests/fixtures/${name}`);
  await expect(page.locator('[data-page="0"]')).toBeVisible();
}

export const isTouch = (info: TestInfo) => info.project.name === 'mobile-chrome';
export const toolButton = (page: Page, name: string) => page.locator('.toolbar').getByRole('button', { name, exact: true });

// Draws a polyline. On phones it goes through CDP touch events so the browser decides between
// scrolling and a pointer stroke, which is exactly what touch-action: none on the pad must win.
export async function strokeAcross(page: Page, info: TestInfo, pts: { x: number; y: number }[]) {
  if (isTouch(info)) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
    for (const p of pts.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(pts[0].x, pts[0].y);
    await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y, { steps: 2 });
    await page.mouse.up();
  }
}
