import type { Page } from '@playwright/test';
import { button, expect, test } from './app';

const session = (calls: { method: string; path: string; body: any }[]) => calls.find((c) => c.method === 'POST' && c.path === '/v1/sessions')?.body;

/** Stops the page's clock, so time only passes with fastForward however slow this machine is. */
const stopClock = async (page: Page) => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);

test('run a routine to the end', async ({ page, open, calls }) => {
  await page.clock.install();
  await open('/routines/r1/run');
  await expect(button(page, 'Start')).toBeVisible();
  await stopClock(page);
  await button(page, 'Start').click();
  await expect(page.getByRole('heading', { name: 'Get ready' })).toBeVisible();
  await page.clock.fastForward(5_500);
  await expect(page.getByText('Step 1 of 3')).toBeVisible();

  // Going back right at the start of step 2 returns to step 1.
  await page.clock.fastForward(3_100);
  await expect(page.getByText('Step 2 of 3')).toBeVisible();
  await button(page, /^Restart step/).click();
  await expect(page.getByText('Step 1 of 3')).toBeVisible();

  await page.clock.fastForward(3_100);
  await expect(page.getByText('Step 2 of 3')).toBeVisible();
  await button(page, 'Skip step').click();
  await page.clock.fastForward(3_100);
  await expect(page.getByRole('heading', { name: 'Well done' })).toBeVisible();
  await expect(page.getByText('2 of 3')).toBeVisible();
  await expect.poll(() => session(calls)?.completionRate).toBe(67); // saved before Done is tapped
  await button(page, 'Done').click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('the countdown can be cancelled or cut short', async ({ page, open }) => {
  await open('/routines/r1/run');
  await button(page, 'Start').click();
  await button(page, 'Cancel').click();
  await expect(button(page, 'Start')).toBeVisible();
  await button(page, 'Start').click();
  await button(page, 'Start now').click();
  await expect(page.getByText('Step 1 of 3')).toBeVisible();
});

test('ending early offers to save the time done', async ({ page, open, calls }) => {
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('timings_countdown', '0'));
  await open('/routines/r1/run');
  await expect(button(page, 'Start')).toBeVisible();
  await stopClock(page);
  await button(page, 'Start').click();
  await expect(page.getByText('Step 1 of 3')).toBeVisible();

  await button(page, 'End routine').click();
  await expect(page.getByText(/under a minute/)).toBeVisible();
  await expect(button(page, 'Save and end')).toHaveCount(0);
  await button(page, 'Keep going').click();

  await page.clock.fastForward(103_000); // step 1, then half of step 2
  await expect(page.getByText('Step 2 of 3')).toBeVisible();
  await button(page, 'End routine').click();
  await button(page, 'Save and end').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect.poll(() => session(calls)).toMatchObject({ durationMinutes: 2 });
  expect(session(calls).completionRate).toBeGreaterThanOrEqual(48);
  expect(session(calls).completionRate).toBeLessThanOrEqual(52);
});

test('with push set up: reminders, and step alerts while the app is hidden', async ({ page, open, data, push, calls }) => {
  push.key = 'BA';
  data.reminders = [];
  await page.addInitScript(() => {
    // Stand-ins: service workers are blocked in tests and push needs a real browser vendor.
    const subscription = {
      options: { applicationServerKey: null }, unsubscribe: async () => true,
      toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } }),
    };
    const registration = { pushManager: { getSubscription: async () => null, subscribe: async () => subscription }, showNotification: async () => {}, getNotifications: async () => [] };
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(registration), register: async () => registration, addEventListener() {}, removeEventListener() {} } });
    Object.defineProperty(window, 'Notification', { value: { permission: 'granted', requestPermission: async () => 'granted' } });
    localStorage.setItem('timings_countdown', '0');
  });
  await open('/routines/r1/run');
  await button(page, 'Set').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sun' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sat' }).click();
  await page.getByLabel('Time', { exact: true }).fill('18:30');
  await button(page, 'Save reminder').click();
  await expect(page.getByText('Weekdays at 6:30 PM')).toBeVisible();
  expect(calls.find((c) => c.path === '/v1/reminders/r1')!.body).toMatchObject({ days: [1, 2, 3, 4, 5], time: '18:30', routineName: 'Evening flow' });

  await button(page, 'Start').click();
  await expect(page.getByText('Step 1 of 3')).toBeVisible();
  const visibility = (state: string) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  const alerts = () => calls.filter((c) => c.path === '/v1/push/alerts');
  expect(alerts()).toHaveLength(0);
  await visibility('hidden');
  await expect.poll(() => alerts().length).toBe(1);
  expect(alerts()[0]!.body.alerts.map((a: any) => a.title)).toEqual(['Hold', 'Stretch', 'Practice complete']);
  await visibility('visible');
  await expect.poll(() => alerts().at(-1)!.body.alerts).toEqual([]);
});
