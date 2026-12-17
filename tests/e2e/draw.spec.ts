import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { isTouch, openFixture, strokeAcross, toolButton } from './helpers';

const A4_W = 595;
const strokes = (page: Page) => page.locator('[data-item-id][data-kind="stroke"]');

// The tests think in PDF view points and convert at the current zoom.
async function toScreen(page: Page, x: number, y: number) {
  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  const z = b.width / A4_W;
  return { x: b.x + x * z, y: b.y + y * z };
}

// A straight drag in view points, sampled densely so the stroke has real length on every device.
async function dragView(page: Page, info: TestInfo, from: [number, number], to: [number, number], n = 12) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    pts.push(await toScreen(page, from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n));
  }
  await strokeAcross(page, info, pts);
}

async function choosePen(page: Page, colour: string, thickness: number) {
  await toolButton(page, 'Pen').click();
  await toolButton(page, 'Pen').click(); // tapping the active tool again opens its options
  await page.getByRole('button', { name: colour, exact: true }).click();
  await page.getByRole('button', { name: `Thickness ${thickness}`, exact: true }).click();
}

test('a red, thickness 5 pen line is one stroke; undo removes it and redo brings it back', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await choosePen(page, 'Red', 5);
  await dragView(page, info, [100, 170], [300, 200]);
  await expect(strokes(page)).toHaveCount(1);
  await expect(strokes(page)).toHaveAttribute('data-color', 'red');
  await toolButton(page, 'Undo').click();
  await expect(strokes(page)).toHaveCount(0);
  await toolButton(page, 'Redo').click();
  await expect(strokes(page)).toHaveCount(1);
});

test('a marker stroke is 35% opaque and sits beneath the other items', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await toolButton(page, 'Pen').click();
  await dragView(page, info, [100, 180], [300, 180]);
  await toolButton(page, 'Marker').click();
  // "Full name:" sits at x 72..127, baseline 142.
  await dragView(page, info, [60, 138], [140, 138]);
  const marker = page.locator('[data-item-id][data-kind="stroke"][data-color="yellow"]');
  await expect(marker).toHaveCount(1);
  expect(await marker.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.35');
  expect(await marker.evaluate((el) => getComputedStyle(el).mixBlendMode)).toBe('multiply');
  // Drawn after the pen line but listed before it: markers are the bottom layer.
  const order = await strokes(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-color')));
  expect(order).toEqual(['yellow', 'blue']);
});

test('the eraser removes whole strokes it crosses, in one undo step', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await toolButton(page, 'Pen').click();
  for (const y of [140, 180, 220]) await dragView(page, info, [100, y], [300, y]);
  await expect(strokes(page)).toHaveCount(3);

  await toolButton(page, 'Eraser').click();
  await dragView(page, info, [200, 125], [200, 195], 20);
  await expect(strokes(page)).toHaveCount(1);

  await toolButton(page, 'Undo').click();
  await expect(strokes(page)).toHaveCount(3);
});

test('an eraser drag that touches nothing adds no undo step', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await toolButton(page, 'Pen').click();
  await dragView(page, info, [100, 180], [300, 180]);
  await toolButton(page, 'Eraser').click();
  await dragView(page, info, [100, 300], [300, 300]);
  await expect(strokes(page)).toHaveCount(1);
  await toolButton(page, 'Undo').click(); // undoes the pen line, not a phantom erase
  await expect(strokes(page)).toHaveCount(0);
});

test('the eraser leaves text and signatures alone', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await toolButton(page, 'Text').click();
  const at = await toScreen(page, 300, 230);
  if (isTouch(info)) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  await page.locator('.draft input[type=text]').fill('Ada Obi');
  await page.keyboard.press('Enter');

  await toolButton(page, 'Sign').click();
  const sheet = page.locator('.sheet');
  await sheet.getByRole('button', { name: 'Draw new' }).click();
  const pad = (await page.locator('.drawpad-canvas').boundingBox())!;
  const sig = Array.from({ length: 12 }, (_, i) => ({ x: pad.x + 20 + (i * (pad.width - 40)) / 11, y: pad.y + pad.height / 2 + Math.sin(i) * 20 }));
  await strokeAcross(page, info, sig);
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await sheet.getByRole('button', { name: 'Place Signature' }).click();
  await expect(page.locator('[data-kind="ink"]')).toHaveCount(1);
  await expect(page.locator('[data-kind="text"]')).toHaveCount(1);

  // A pen line through both, then an eraser pass over everything: only the line may go.
  const ink = (await page.locator('[data-kind="ink"]').boundingBox())!;
  const txt = (await page.locator('[data-kind="text"]').boundingBox())!;
  const left = Math.min(ink.x, txt.x) - 10;
  const right = Math.max(ink.x + ink.width, txt.x + txt.width) + 10;
  await toolButton(page, 'Pen').click();
  const y1 = ink.y + ink.height / 2;
  await strokeAcross(page, info, Array.from({ length: 10 }, (_, i) => ({ x: left + ((right - left) * i) / 9, y: y1 })));
  await expect(strokes(page)).toHaveCount(1);
  await toolButton(page, 'Eraser').click();
  for (const box of [ink, txt]) {
    const y = box.y + box.height / 2;
    await strokeAcross(page, info, Array.from({ length: 10 }, (_, i) => ({ x: left + ((right - left) * i) / 9, y })));
  }
  await expect(strokes(page)).toHaveCount(0);
  await expect(page.locator('[data-kind="ink"]')).toHaveCount(1);
  await expect(page.locator('[data-kind="text"]')).toHaveCount(1);
});

test('the last pen colour and thickness are remembered after a reload', async ({ page }) => {
  await openFixture(page, 'label.pdf');
  await choosePen(page, 'Dark Blue', 8);
  await page.reload();
  await page.locator('input[type=file]').setInputFiles('tests/fixtures/label.pdf');
  await expect(page.locator('[data-page="0"]')).toBeVisible();
  await toolButton(page, 'Pen').click();
  await toolButton(page, 'Pen options').click();
  await expect(page.getByRole('button', { name: 'Dark Blue', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Thickness 8', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('the marker has its own palette and remembers it separately', async ({ page }) => {
  await openFixture(page, 'label.pdf');
  await toolButton(page, 'Marker options').click();
  await expect(page.getByRole('group', { name: 'Colour' }).getByRole('button')).toHaveCount(5);
  await expect(page.getByRole('group', { name: 'Thickness' }).getByRole('button')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Yellow', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Thickness 14', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Pink', exact: true }).click();
  await toolButton(page, 'Pen options').click();
  await expect(page.getByRole('group', { name: 'Colour' }).getByRole('button')).toHaveCount(8);
  await expect(page.getByRole('button', { name: 'Blue', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('a drawn stroke can be selected, recoloured and deleted with Select', async ({ page }, info) => {
  await openFixture(page, 'label.pdf');
  await toolButton(page, 'Pen').click();
  await dragView(page, info, [100, 180], [300, 180]);
  await toolButton(page, 'Select').click();
  const at = await toScreen(page, 200, 180);
  if (isTouch(info)) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
  await expect(strokes(page)).toHaveAttribute('data-selected', 'true');
  await page.getByRole('button', { name: 'Green', exact: true }).click();
  await expect(strokes(page)).toHaveAttribute('data-color', 'green');
  await toolButton(page, 'Delete').click();
  await expect(strokes(page)).toHaveCount(0);
});

test('Delete stays on screen on a 375 px phone once an item is selected', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await openFixture(page, 'label.pdf');
  // A dragged box is selected as soon as it is drawn.
  await toolButton(page, 'Box').click();
  await dragView(page, info, [250, 200], [380, 240], 6);
  await expect(page.locator('[data-item-id][data-kind="rect"]')).toHaveAttribute('data-selected', 'true');
  const del = toolButton(page, 'Delete');
  await expect(del).toBeVisible();
  const b = (await del.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(375);
  expect(b.y + b.height).toBeLessThanOrEqual(667);
});

test.describe('two fingers while a drawing tool is active (phone)', () => {
  test.beforeEach(({}, info) => {
    test.skip(!isTouch(info));
  });

  const two = (cx: number, cy: number, d: number) => [
    { x: cx - d, y: cy, id: 1 },
    { x: cx + d, y: cy, id: 2 },
  ];

  test('a two-finger drag scrolls the document and draws nothing', async ({ page }) => {
    await openFixture(page, 'mixed.pdf');
    await toolButton(page, 'Pen').click();
    const scroller = page.locator('.scroller');
    const top0 = await scroller.evaluate((el) => el.scrollTop);
    const cdp = await page.context().newCDPSession(page);
    const cx = 200;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx - 40, y: 400, id: 1 }, { x: cx + 40, y: 400, id: 2 }] });
    for (let y = 380; y >= 200; y -= 20) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx - 40, y, id: 1 }, { x: cx + 40, y, id: 2 }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(top0 + 100);
    await expect(strokes(page)).toHaveCount(0);
  });

  test('a second finger landing mid-stroke drops the stroke', async ({ page }) => {
    await openFixture(page, 'label.pdf');
    await toolButton(page, 'Pen').click();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 300, id: 1 }] });
    for (let x = 110; x <= 160; x += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 300, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 160, y: 300, id: 1 }, { x: 260, y: 300, id: 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 170, y: 300, id: 1 }, { x: 250, y: 300, id: 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(strokes(page)).toHaveCount(0);
    await expect(toolButton(page, 'Undo')).toBeDisabled();
  });

  test('a pinch changes the page width and draws nothing', async ({ page }) => {
    await openFixture(page, 'label.pdf');
    await toolButton(page, 'Pen').click();
    const w0 = (await page.locator('[data-page="0"]').boundingBox())!.width;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(200, 250, 30) });
    for (let d = 40; d <= 100; d += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(200, 250, d) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => (await page.locator('[data-page="0"]').boundingBox())!.width).toBeGreaterThan(w0 * 1.5);
    await expect(strokes(page)).toHaveCount(0);
  });

  test('Select mode: a second finger joining a native scroll does not double the pan', async ({ page }) => {
    await openFixture(page, 'mixed.pdf');
    const scroller = page.locator('.scroller');
    const cdp = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [{ x: 150, y: 450, id: 1 }]);
    for (let y = 430; y >= 350; y -= 20) await send('touchMove', [{ x: 150, y, id: 1 }]); // native scroll begins
    await page.waitForTimeout(100);
    const before = await scroller.evaluate((el) => el.scrollTop);
    await send('touchStart', [{ x: 150, y: 350, id: 1 }, { x: 250, y: 350, id: 2 }]);
    for (let y = 330; y >= 170; y -= 20) await send('touchMove', [{ x: 150, y, id: 1 }, { x: 250, y, id: 2 }]);
    // Read before lifting: a native fling after touchEnd would add distance unrelated to the pan.
    const moved = (await scroller.evaluate((el) => el.scrollTop)) - before;
    await send('touchEnd', []);
    // The fingers travelled 180 px; native scroll alone matches that, a second manual pan would give ~360.
    expect(moved).toBeLessThan(180 * 1.3);
  });
});
