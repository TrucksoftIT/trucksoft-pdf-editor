import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { pickTool, toolButton } from './helpers';

const A4_W = 595;

async function open(page: Page, name: string) {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles(`tests/fixtures/${name}`);
  await expect(page.locator('[data-page="0"]')).toBeVisible();
}

const pageBox = async (page: Page, index = 0) => (await page.locator(`[data-page="${index}"]`).boundingBox())!;
const isTouch = (info: TestInfo) => info.project.name === 'mobile-chrome';
const tool = toolButton;

// Page-point helpers: the tests think in PDF view points and convert at the current zoom.
async function toScreen(page: Page, x: number, y: number) {
  const b = await pageBox(page);
  const z = b.width / A4_W;
  return { x: b.x + x * z, y: b.y + y * z, z };
}

async function tapAt(page: Page, info: TestInfo, x: number, y: number) {
  if (isTouch(info)) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

// Real touch drags go through CDP so the browser decides between scrolling and a pointer drag,
// which is exactly what touch-action: none on items has to win.
async function dragAt(page: Page, info: TestInfo, from: { x: number; y: number }, to: { x: number; y: number }) {
  if (isTouch(info)) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
  }
}

const items = (page: Page, kind?: string) => page.locator(kind ? `[data-item-id][data-kind="${kind}"]` : '[data-item-id]');

test('text snaps to the baseline of the label it is tapped beside', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await pickTool(page, 'Text');
  // "Full name:" sits at x 72..~127, baseline 142 in view points; tap 20 pt to its right.
  const at = await toScreen(page, 147, 138);
  await tapAt(page, info, at.x, at.y);
  await page.locator('.draft input[type=text]').fill('Ada Obi');
  await page.keyboard.press('Enter');

  const item = items(page, 'text');
  await expect(item).toHaveCount(1);
  const baseline = Number(await item.getAttribute('data-baseline'));
  expect(Math.abs(baseline - 142) * at.z).toBeLessThan(1);
  await expect(item).toContainText('Ada Obi');
  // The tool returns to select once the text is placed.
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true');
});

test('a text box opened and abandoned leaves nothing behind', async ({ page }, info) => {
  await open(page, 'label.pdf');
  const at = await toScreen(page, 300, 230);

  await pickTool(page, 'Text');
  await tapAt(page, info, at.x, at.y);
  await page.locator('.draft input[type=text]').fill('x');
  await page.locator('.draft input[type=text]').fill('');
  await page.keyboard.press('Enter');
  await expect(page.locator('.draft')).toHaveCount(0);

  await pickTool(page, 'Text');
  await tapAt(page, info, at.x, at.y);
  await expect(page.locator('.draft')).toHaveCount(1);
  await page.locator('.draft input[type=text]').fill('typed then cancelled');
  await page.keyboard.press('Escape');
  await expect(page.locator('.draft')).toHaveCount(0);

  await expect(items(page)).toHaveCount(0);
  await expect(tool(page, 'Undo')).toBeDisabled();
});

test('dragging an item moves it and Undo puts it back', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await pickTool(page, 'Tick');
  const at = await toScreen(page, 300, 200);
  await tapAt(page, info, at.x, at.y);
  const tick = items(page, 'tick');
  await expect(tick).toHaveCount(1);

  // Compare against the page box so a native scroll would not be mistaken for a move.
  const rel = async () => {
    const t = (await tick.boundingBox())!;
    const p = await pageBox(page);
    return { x: t.x - p.x, y: t.y - p.y };
  };
  const before = await rel();
  const t = (await tick.boundingBox())!;
  const from = { x: t.x + t.width / 2, y: t.y + t.height / 2 };
  await dragAt(page, info, from, { x: from.x + 60, y: from.y + 40 });
  await expect.poll(async () => (await rel()).x).toBeGreaterThan(before.x + 50);
  const after = await rel();
  expect(Math.abs(after.x - before.x - 60)).toBeLessThan(4);
  expect(Math.abs(after.y - before.y - 40)).toBeLessThan(4);

  await tool(page, 'Undo').click();
  await expect.poll(async () => Math.abs((await rel()).x - before.x)).toBeLessThan(1);
  expect(Math.abs((await rel()).y - before.y)).toBeLessThan(1);
});

test('a red tick, a dragged box, and Delete removes the selected one', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await pickTool(page, 'Tick');
  await page.locator('.toolbar').getByRole('button', { name: 'Red', exact: true }).click();
  const t = await toScreen(page, 200, 180);
  await tapAt(page, info, t.x, t.y);
  const tick = items(page, 'tick');
  await expect(tick).toHaveCount(1);
  await expect(tick).toHaveAttribute('data-color', 'red');

  await pickTool(page, 'Box');
  const a = await toScreen(page, 250, 220);
  const b = await toScreen(page, 380, 260);
  await dragAt(page, info, a, b);
  const box = items(page, 'rect');
  await expect(box).toHaveCount(1);
  await expect(box).toHaveAttribute('data-selected', 'true');

  await tool(page, 'Delete').click();
  await expect(box).toHaveCount(0);
  await expect(tick).toHaveCount(1);

  // The Delete key does the same when focus is not in a text input.
  await tick.click({ force: true }); // lands on the item's grab area
  await expect(tick).toHaveAttribute('data-selected', 'true');
  await page.keyboard.press('Delete');
  await expect(items(page)).toHaveCount(0);
});

test('double-clicking text edits it', async ({ page }, info) => {
  test.skip(isTouch(info), 'double-tap is the same two-click path; the mouse project covers it');
  await open(page, 'label.pdf');
  await pickTool(page, 'Text');
  const at = await toScreen(page, 300, 230);
  await tapAt(page, info, at.x, at.y);
  await page.locator('.draft input[type=text]').fill('Ada');
  await page.keyboard.press('Enter');
  await items(page, 'text').dblclick({ force: true }); // the grab area sits on top
  const input = page.locator('.draft input[type=text]');
  await expect(input).toHaveValue('Ada');
  await input.fill('Ada Obi');
  await page.keyboard.press('Enter');
  await expect(items(page, 'text')).toContainText('Ada Obi');
  await expect(items(page)).toHaveCount(1);
});

test('form fields take input and Undo reverts the last field change', async ({ page }) => {
  await open(page, 'form.pdf');
  const name = page.getByLabel('fullName');
  const depot = page.getByLabel('depot');
  await name.fill('Ada Obi');
  await name.press('Tab');
  await depot.selectOption('Kano');
  await expect(name).toHaveValue('Ada Obi');
  await expect(depot).toHaveValue('Kano');

  await tool(page, 'Undo').click();
  await expect(depot).toHaveValue('');
  await expect(name).toHaveValue('Ada Obi');
  await tool(page, 'Redo').click();
  await expect(depot).toHaveValue('Kano');
  await tool(page, 'Undo').click();
  await tool(page, 'Undo').click();
  await expect(name).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Sign here' })).toHaveCount(1);
});

test('the toolbar is at the bottom on a phone and under the top bar on desktop', async ({ page }, info) => {
  await open(page, 'label.pdf');
  const bar = (await page.locator('.toolbar').boundingBox())!;
  const scroller = (await page.locator('.scroller').boundingBox())!;
  if (isTouch(info)) expect(bar.y).toBeGreaterThanOrEqual(scroller.y + scroller.height - 1);
  else expect(bar.y + bar.height).toBeLessThanOrEqual(scroller.y + 1);
});

test('a corner handle resizes the box, and is at least 44 px on touch', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await pickTool(page, 'Box');
  await dragAt(page, info, await toScreen(page, 250, 200), await toScreen(page, 330, 240));
  const box = items(page, 'rect');
  await expect(box).toHaveAttribute('data-selected', 'true');
  const before = (await box.boundingBox())!;
  const handle = page.locator('[data-handle="se"]');
  const h = (await handle.boundingBox())!;
  if (isTouch(info)) {
    expect(h.width).toBeGreaterThanOrEqual(44);
    expect(h.height).toBeGreaterThanOrEqual(44);
  }
  const from = { x: h.x + h.width / 2, y: h.y + h.height / 2 };
  await dragAt(page, info, from, { x: from.x + 40, y: from.y + 30 });
  await expect.poll(async () => (await box.boundingBox())!.width).toBeGreaterThan(before.width + 30);
  const after = (await box.boundingBox())!;
  expect(Math.abs(after.x - before.x)).toBeLessThan(2);
  expect(after.height).toBeGreaterThan(before.height + 20);
});

test('a second finger landing mid-drag abandons the move', async ({ page }, info) => {
  test.skip(!isTouch(info), 'pinch is touch only');
  await open(page, 'label.pdf');
  await pickTool(page, 'Tick');
  const at = await toScreen(page, 300, 200);
  await tapAt(page, info, at.x, at.y);
  const tick = items(page, 'tick');
  await expect(tick).toHaveCount(1);
  const frac = async () => {
    const t = (await tick.boundingBox())!;
    const p = await pageBox(page);
    return { x: (t.x + t.width / 2 - p.x) / p.width, y: (t.y + t.height / 2 - p.y) / p.height };
  };
  const before = await frac();
  const t = (await tick.boundingBox())!;
  const a = { x: t.x + t.width / 2, y: t.y + t.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...a, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + 25, y: a.y + 25, id: 1 }] });
  const two = (d: number) => [{ x: a.x + 25, y: a.y + 25, id: 1 }, { x: a.x + 25 + d, y: a.y + 25, id: 2 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(60) });
  for (let d = 70; d <= 120; d += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(d) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  const after = await frac();
  expect(Math.abs(after.x - before.x)).toBeLessThan(0.01);
  expect(Math.abs(after.y - before.y)).toBeLessThan(0.01);
  // Only the placement is in history: one Undo empties the page, so no move step was recorded.
  await tool(page, 'Undo').click();
  await expect(items(page)).toHaveCount(0);
});

test('on a 375x667 phone the pages keep at least 60% of the height for every tool', async ({ page }, info) => {
  test.skip(!isTouch(info), 'phone layout');
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 'label.pdf');
  for (const name of ['Select', 'Text', 'Tick']) {
    await pickTool(page, name);
    const s = (await page.locator('.scroller').boundingBox())!;
    expect(s.height, name).toBeGreaterThanOrEqual(0.6 * 667);
  }
});

test('Enter still commits typed text when the snap data cannot be loaded', async ({ page }, info) => {
  await page.route('**/textLines-*.js', (r) => r.abort());
  await open(page, 'label.pdf');
  await pickTool(page, 'Text');
  const at = await toScreen(page, 147, 138);
  await tapAt(page, info, at.x, at.y);
  await page.locator('.draft input[type=text]').fill('Ada');
  await page.keyboard.press('Enter');
  await expect(items(page, 'text')).toHaveCount(1);
  await expect(items(page, 'text')).toContainText('Ada');
});

test('a placed tick stays selected, so it can be recoloured or deleted at once', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await pickTool(page, 'Cross');
  const at = await toScreen(page, 300, 200);
  await tapAt(page, info, at.x, at.y);
  const cross = items(page, 'cross');
  await expect(cross).toHaveCount(1);
  await expect(cross).toHaveAttribute('data-selected', 'true');
  await page.locator('.toolbar').getByRole('button', { name: 'Green', exact: true }).click();
  await expect(cross).toHaveAttribute('data-color', 'green');
  await tool(page, 'Delete').click();
  await expect(items(page)).toHaveCount(0);
});

test('a box can be filled with a colour under its outline; Undo takes the fill away', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await pickTool(page, 'Box');
  // New boxes start empty.
  await expect(page.locator('.toolbar').getByRole('button', { name: 'No fill', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await dragAt(page, info, await toScreen(page, 250, 200), await toScreen(page, 380, 260));
  const box = items(page, 'rect');
  await expect(box).toHaveAttribute('data-selected', 'true');
  await expect(box).toHaveAttribute('data-fill', 'none');

  await page.locator('.toolbar').getByRole('button', { name: 'Fill: Green', exact: true }).click();
  await expect(box).toHaveAttribute('data-fill', 'green');
  await expect(box).toHaveAttribute('data-color', 'black'); // the outline keeps its own colour
  expect(await box.locator('path').evaluate((el) => getComputedStyle(el).fill)).toBe('rgb(46, 125, 50)');
  await expect(page.locator('.toolbar').getByRole('button', { name: 'Fill: Green', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await tool(page, 'Undo').click();
  await expect(box).toHaveAttribute('data-fill', 'none');
  await expect(box).toHaveCount(1); // only the fill was undone, not the box
});

test('a box can have no outline; a box with neither outline nor fill is refused with a note', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await pickTool(page, 'Box');
  const bar = page.locator('.toolbar');
  await dragAt(page, info, await toScreen(page, 250, 200), await toScreen(page, 380, 260));
  const box = items(page, 'rect');
  await expect(box).toHaveAttribute('data-color', 'black');

  // Outline only: dropping the outline would leave nothing, so it is refused.
  await bar.getByRole('button', { name: 'No outline', exact: true }).click();
  await expect(bar.getByText('A box needs an outline or a fill.')).toBeVisible();
  await expect(box).toHaveAttribute('data-color', 'black');
  await expect(box).toHaveAttribute('data-fill', 'none');

  // With a fill, no outline is fine: only the fill shows, and the note goes.
  await bar.getByRole('button', { name: 'Fill: Green', exact: true }).click();
  await expect(bar.getByText('A box needs an outline or a fill.')).toHaveCount(0);
  await bar.getByRole('button', { name: 'No outline', exact: true }).click();
  await expect(box).toHaveAttribute('data-color', 'none');
  const shape = box.locator('path');
  expect(await shape.evaluate((el) => getComputedStyle(el).stroke)).toBe('none');
  expect(await shape.evaluate((el) => getComputedStyle(el).fill)).toBe('rgb(46, 125, 50)');
  await expect(bar.getByRole('button', { name: 'No outline', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // Selection handles still show on a box with no outline.
  await expect(page.locator('.sel-outline')).toBeVisible();
  await expect(page.locator('.handle').first()).toBeVisible();

  // And no fill is refused in turn while there is no outline.
  await bar.getByRole('button', { name: 'No fill', exact: true }).click();
  await expect(bar.getByText('A box needs an outline or a fill.')).toBeVisible();
  await expect(box).toHaveAttribute('data-fill', 'green');

  // White outline and fill.
  await bar.getByRole('button', { name: 'Outline: White', exact: true }).click();
  await bar.getByRole('button', { name: 'Fill: White', exact: true }).click();
  expect(await shape.evaluate((el) => getComputedStyle(el).fill)).toBe('rgb(255, 255, 255)');
  expect(await shape.evaluate((el) => getComputedStyle(el).stroke)).toBe('rgb(255, 255, 255)');
  await expect(page.locator('.sel-outline')).toBeVisible();
});

test('the Box tool remembers its last fill for new boxes', async ({ page }, info) => {
  await open(page, 'label.pdf');
  await pickTool(page, 'Box');
  await page.locator('.toolbar').getByRole('button', { name: 'Fill: Orange', exact: true }).click();
  await dragAt(page, info, await toScreen(page, 250, 200), await toScreen(page, 380, 260));
  await expect(items(page, 'rect')).toHaveAttribute('data-fill', 'orange');
  await pickTool(page, 'Box');
  await expect(page.locator('.toolbar').getByRole('button', { name: 'Fill: Orange', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
