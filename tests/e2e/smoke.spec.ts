import { test, expect } from '@playwright/test';

test('open screen shows heading and a PDF file input', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveAttribute('accept', 'application/pdf');
});
