// Checks how the router handles missing data and logging in
import { expect, test, type Page } from '@playwright/test';

const login = async (page: Page) => {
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

// Data read by one user must not be shown to the next user

const headers = { 'X-Requested-With': 'XMLHttpRequest' };

/** Creates a user without any privileges */
const createUser = async (page: Page, loginId: string) => {
  const res = await page.request.post('/api/admin/users', {
    headers,
    data: {
      userEmail: `${loginId}@example.com`,
      loginId,
      description: loginId,
      password: 'e2e-password',
      groups: [],
      preferences: { theme: 'mode_white', personalInfoView: false },
      loginEnabled: true
    }
  });
  expect(res.ok()).toBe(true);
};

const loginWithForm = async (page: Page, loginId: string) => {
  await page.goto('/');
  await page.locator('input').first().fill(loginId);
  await page.locator('input[type=password]').fill('e2e-password');
  await page.locator('input[type=password]').press('Enter');
  await page.waitForURL(/\/home$/);
};

/** Moves to another page without reloading */
const navigateInApp = (page: Page, path: string) =>
  page.evaluate(path => {
    history.pushState({}, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

test('does not show the data of the previous user', async ({ page }) => {
  await login(page);
  await createUser(page, 'e2e-next-user');
  await page.goto('/admin/user');
  await expect(page.getByText('circus@circus.example.com')).toBeVisible();
  await page.getByText('Logout').click();
  await loginWithForm(page, 'e2e-next-user');
  await navigateInApp(page, '/admin/user');
  await expect(page.getByText('You do not have access')).toBeVisible();
  await expect(page.getByText('circus@circus.example.com')).toHaveCount(0);
});

test('stops a tab after another tab logs in as another user', async ({
  context
}) => {
  const page = await context.newPage();
  await login(page);
  await createUser(page, 'e2e-other-tab');
  await page.goto('/admin/user');
  await expect(page.getByText('circus@circus.example.com')).toBeVisible();
  await navigateInApp(page, '/tokens');
  await expect(page.getByText('Permanent API Access Tokens')).toBeVisible();

  const other = await context.newPage();
  await loginWithForm(other, 'e2e-other-tab');

  const requested: string[] = [];
  page.on('request', req => requested.push(new URL(req.url()).pathname));
  await navigateInApp(page, '/admin/user');
  await expect(
    page.getByText('Please reload this page.').first()
  ).toBeVisible();
  await expect(page.getByText('circus@circus.example.com')).toHaveCount(0);
  expect(requested).not.toContain('/api/admin/users');
});
