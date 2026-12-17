import { test, expect } from '@playwright/test';
import { isTouch, openFixture, pickTool, toolButton } from './helpers';

test('every toolbar button is named, and its tooltip shows on hover and on keyboard focus', async ({ page }, info) => {
  test.skip(isTouch(info), 'hover and Tab are desktop');
  await openFixture(page, 'label.pdf');
  const unnamed = await page.locator('.toolbar button, .topbar button').evaluateAll((els) => els.filter((b) => !b.getAttribute('aria-label') && !b.textContent?.trim()).length);
  expect(unnamed).toBe(0);

  await toolButton(page, 'Pen').hover();
  await expect(page.getByRole('tooltip', { name: 'Pen (P)' })).toBeVisible();
  // The tooltip describes its button.
  await expect(toolButton(page, 'Pen')).toHaveAccessibleDescription('Pen (P)');

  await page.mouse.move(0, 400);
  await expect(page.getByRole('tooltip', { name: 'Pen (P)' })).toBeHidden();
  await toolButton(page, 'Select').focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab'); // keyboard focus, so :focus-visible applies
  await expect(page.getByRole('tooltip', { name: 'Select (V)' })).toBeVisible();
});

test('V, T, P, M and E choose tools, but not while typing', async ({ page }, info) => {
  test.skip(isTouch(info), 'keyboard shortcuts are desktop');
  await openFixture(page, 'label.pdf');
  await page.keyboard.press('p');
  await expect(toolButton(page, 'Pen')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('m');
  await expect(toolButton(page, 'Marker')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('e');
  await expect(toolButton(page, 'Eraser')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('v');
  await expect(toolButton(page, 'Select')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('t');
  await expect(toolButton(page, 'Text')).toHaveAttribute('aria-pressed', 'true');

  const b = (await page.locator('[data-page="0"]').boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + 300);
  await page.locator('.draft input[type=text]').pressSequentially('pvme');
  await expect(page.locator('.draft input[type=text]')).toHaveValue('pvme');
  await expect(toolButton(page, 'Text')).toHaveAttribute('aria-pressed', 'true');
});

test.describe('phone bottom bar', () => {
  test.beforeEach(({}, info) => {
    test.skip(!isTouch(info), 'phone layout');
  });

  test('a group opens a one-row tray; choosing a tool closes it and the group shows that tool', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await openFixture(page, 'label.pdf');
    const draw = toolButton(page, 'Draw group');
    await expect(toolButton(page, 'Marker')).toBeHidden();
    await draw.click();
    await expect(draw).toHaveAttribute('aria-expanded', 'true');
    const tray = page.getByRole('group', { name: 'Draw tools' });
    for (const name of ['Pen', 'Marker', 'Eraser', 'Line', 'Box']) await expect(tray.getByRole('button', { name, exact: true })).toBeVisible();
    // One row: every tool sits at the same height, inside the screen.
    const boxes = await tray.getByRole('button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ top: Math.round(r.top), right: r.right })));
    expect(new Set(boxes.map((r) => r.top)).size).toBe(1);
    expect(Math.max(...boxes.map((r) => r.right))).toBeLessThanOrEqual(375);

    await tray.getByRole('button', { name: 'Marker', exact: true }).click();
    await expect(tray).toHaveCount(0);
    await expect(draw).toHaveAttribute('aria-expanded', 'false');
    await expect(draw).toHaveClass(/\bon\b/);
    await expect(draw).toHaveAccessibleDescription('Draw: Marker');
    // The group button now wears the marker's icon.
    expect(await draw.locator('svg').getAttribute('class')).toContain('highlighter');

    // A tap outside puts an open tray away.
    await toolButton(page, 'Text group').click();
    await expect(page.getByRole('group', { name: 'Text tools' })).toBeVisible();
    await page.locator('.topbar').tap({ position: { x: 5, y: 5 } });
    await expect(page.getByRole('group', { name: 'Text tools' })).toHaveCount(0);
  });

  test('a long press shows the name without using the button', async ({ page }) => {
    await openFixture(page, 'label.pdf');
    const btn = toolButton(page, 'Insert group');
    const r = (await btn.boundingBox())!;
    const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await page.waitForTimeout(700);
    await expect(page.getByRole('tooltip', { name: 'Insert' })).toBeVisible();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await expect(page.getByRole('group', { name: 'Insert tools' })).toHaveCount(0);
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    // The next ordinary tap works as usual.
    await btn.tap();
    await expect(page.getByRole('group', { name: 'Insert tools' })).toBeVisible();
  });

  test('Pen and Marker colour and thickness are reachable from the tray', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await openFixture(page, 'label.pdf');
    await pickTool(page, 'Pen options');
    await expect(page.getByRole('group', { name: 'Colour' }).getByRole('button')).toHaveCount(8);
    await expect(page.getByRole('group', { name: 'Thickness' }).getByRole('button')).toHaveCount(5);
    await page.getByRole('button', { name: 'Thickness 8', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Thickness 8', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });
});
