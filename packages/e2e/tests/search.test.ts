// Edits a search condition and checks that it is kept in the URL
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  const res = await page.request.post('/api/session', {
    data: { username: 'circus', password: 'circus' },
    headers: { 'X-Requested-With': 'XMLHttpRequest' }
  });
  expect(res.ok()).toBe(true);
});

test('search condition bar', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', err => problems.push(`page error: ${err.message}`));
  page.on('response', res => {
    if (res.url().includes('/api/') && res.status() >= 400) {
      problems.push(`HTTP ${res.status()}: ${new URL(res.url()).pathname}`);
    }
  });
  const q = () => new URL(page.url()).searchParams.get('q');

  await page.goto('/browse/series');
  await page.waitForLoadState('networkidle');

  // Add a chip with the popovers
  await page.getByRole('button', { name: 'Add condition' }).click();
  await page.getByPlaceholder('Field').fill('modality');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '(Choose)' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'MR' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect.poll(q).toBe('modality:MR');

  // Write as text; a date inside NOT
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.locator('textarea').fill('modality:MR -createdAt:>=-6d');
  await page.keyboard.press('Enter');
  await expect.poll(q).toBe('modality:MR -createdAt:>=-6d');
  await page.waitForLoadState('networkidle');

  // The condition comes back from the URL
  await page.reload();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('NOT', { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});
