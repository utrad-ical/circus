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

test('series summary fits the delete confirmation', async ({ page }) => {
  await page.goto('/browse/series');
  const row = page.locator('.data-grid > ul > li').first();
  await row.getByRole('button', { name: 'Actions' }).click();
  await row.getByRole('menuitem', { name: 'Delete' }).click();
  const dialog = page.getByRole('dialog');
  const summary = dialog.getByRole('list');
  await expect(summary).toBeVisible();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await summary.evaluate(el => {
      const bounds = el.closest('dialog')!.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      return rect.left >= bounds.left && rect.right <= bounds.right;
    });
    expect(fits).toBe(true);
  }
  await dialog.getByRole('button', { name: 'Cancel' }).click();
});

for (const [resource, idLabel] of [
  ['series', 'Series UID'],
  ['case', 'Case ID'],
  ['plugin-jobs', 'Job ID']
]) {
  test(`${resource} row navigation keeps selection and actions separate`, async ({
    page
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const path = '/browse/' + resource;
    await page.goto(path);
    const row = page.locator('.data-grid > ul > li').first();
    const link = row.getByRole('link').first();
    await expect(link).toBeVisible();
    const href = await link.getAttribute('href');
    const checkbox = row.getByRole('checkbox');
    await checkbox.check();
    await expect(checkbox).toBeChecked();
    expect(
      await page
        .locator('#app')
        .evaluate(el => el.scrollWidth <= el.clientWidth)
    ).toBe(true);

    await row.getByRole('button', { name: 'Actions' }).click();
    const menu = row.getByRole('menu');
    if (resource === 'series') {
      await expect(
        menu.getByRole('menuitem', { name: 'New Case' })
      ).toHaveAttribute('href', /^\/new-case\//);
      await expect(
        menu.getByRole('menuitem', { name: 'New Job' })
      ).toHaveAttribute('href', /^\/new-job\//);
    }
    const id = menu.getByRole('menuitem').filter({ hasText: idLabel });
    await id.click();
    await expect(id.getByTitle('Copied')).toBeVisible();
    if (resource === 'series') {
      await menu.getByRole('menuitem', { name: /Study UID/ }).click();
      await expect(menu.getByTitle('Copied')).toHaveCount(2);
    }
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(path);
    await expect(link.locator('button, input, a')).toHaveCount(0);
    await link.click();
    await expect(page).toHaveURL(href!);
  });
}
