import { bootstrap, button, daysAgo, expect, test } from './app';

test('settings are kept: theme, spoken counts, countdown', async ({ page, open }) => {
  await open('/settings');
  await page.getByText('Light', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('switch', { name: /Count reps out loud/ }).click();
  await page.getByText('10 sec', { exact: true }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByRole('switch', { name: /Count reps out loud/ })).not.toBeChecked();
  await expect(page.getByLabel('10 sec')).toBeChecked();
});

test('progress: earlier weeks, all-time totals and older sessions', async ({ page, open, data, calls }) => {
  data.historyTotals = { sessions: 1234, minutes: 6000, bestStreak: 45, latestRun: null };
  await open('/history');
  await expect(page.getByText('1,234')).toBeVisible();
  await expect(page.getByText('45 days')).toBeVisible();
  await expect(button(page, 'Next week')).toBeDisabled();
  await button(page, 'Previous week').click();
  await expect(page.getByRole('heading', { name: 'Last week' })).toBeVisible();
  await button(page, 'Previous week').click();
  await expect.poll(() => calls.some((c) => c.method === 'GET' && c.path === '/v1/sessions')).toBe(true);
});

test('progress works without server totals', async ({ page, open, data }) => {
  data.history = [...bootstrap().history, { id: 'old', routineName: 'Old one', timestamp: '', createdAt: daysAgo(15), durationMinutes: 5, completionRate: 50 }];
  await open('/history');
  await expect(page.getByText('50% of steps')).toBeVisible();
});

test('delete the account only after typing the word', async ({ page, open, calls }) => {
  await open('/settings');
  await button(page, 'Delete account').click();
  await expect(button(page, 'Delete my account')).toBeDisabled();
  await page.getByLabel('Type DELETE to confirm').fill('delete');
  await button(page, 'Delete my account').click();
  await expect(page.getByText('Your account has been deleted.')).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(calls.some((c) => c.method === 'DELETE' && c.path === '/v1/account')).toBe(true);
});

test('nothing scrolls sideways on a small phone', async ({ page, open }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const path of ['/dashboard', '/routines', '/history', '/settings', '/routines/r1/edit', '/routines/r1/run']) {
    await open(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
});
