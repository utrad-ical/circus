// Checks how the router handles missing data and logging in
import { expect, test } from '@playwright/test';

const login = async (page: import('@playwright/test').Page) => {
  const res = await page.request.post('/api/session', {
    data: { username: 'circus', password: 'circus' },
    headers: { 'X-Requested-With': 'XMLHttpRequest' }
  });
  expect(res.ok()).toBe(true);
};

test('shows an error for data that does not exist', async ({ page }) => {
  await login(page);
  await page.goto('/series/1.2.3.4.5.6.7.8.9');
  await expect(
    page.getByText('The requested data was not found.')
  ).toBeVisible();
  await expect(page.getByRole('navigation').first()).toBeVisible();
});

test('asks to log in without loading the page data', async ({ page }) => {
  const { seriesUid } = JSON.parse(process.env.E2E_SEED!);
  const requested: string[] = [];
  page.on('request', req => requested.push(new URL(req.url()).pathname));
  await page.goto(`/series/${seriesUid}`);
  await expect(page.getByText('You are not logged in')).toBeVisible();
  expect(requested).not.toContain(`/api/series/${seriesUid}`);
});
