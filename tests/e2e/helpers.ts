import { expect, type Page, type TestInfo } from '@playwright/test';

export async function openFixture(page: Page, name: string) {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles(`tests/fixtures/${name}`);
  await expect(page.locator('[data-page="0"]')).toBeVisible();
}

export const isTouch = (info: TestInfo) => info.project.name === 'mobile-chrome';
export const toolButton = (page: Page, name: string) => page.locator('.toolbar').getByRole('button', { name, exact: true });

// On a phone most tools sit in a group's tray above the bottom bar; desktop shows them all.
const GROUP_OF: Record<string, string> = {
  Text: 'Text', Date: 'Text', Tick: 'Text', Cross: 'Text',
  Pen: 'Draw', 'Pen options': 'Draw', Marker: 'Draw', 'Marker options': 'Draw', Eraser: 'Draw', Line: 'Draw', Box: 'Draw',
  Signature: 'Insert', Image: 'Insert',
};

// Chooses a tool by its name, opening its group's tray first where the layout has one.
export async function pickTool(page: Page, name: string) {
  const button = toolButton(page, name);
  if (!(await button.isVisible()) && GROUP_OF[name]) await toolButton(page, `${GROUP_OF[name]} group`).click();
  await button.click();
}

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

// Saving goes to a plain download in these tests; where the browser can share files the app offers a
// share dialog instead, which would make the flow depend on the device.
export const noShare = (page: Page) => page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined, configurable: true }));

// Draws a wavy signature in the pad of an open Sign sheet, saves it, and places it on the page.
export async function drawAndPlaceSignature(page: Page, info: TestInfo) {
  await pickTool(page, 'Signature');
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Draw new' }).click();
  const b = (await page.locator('.drawpad-canvas').boundingBox())!;
  const pts = Array.from({ length: 20 }, (_, i) => ({ x: b.x + 20 + (i * (b.width - 40)) / 19, y: b.y + b.height * 0.5 + Math.sin(i / 2) * b.height * 0.25 }));
  await strokeAcross(page, info, pts);
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await sheet.getByRole('button', { name: /^Place/ }).first().click();
}
