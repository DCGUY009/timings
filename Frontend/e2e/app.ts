import { expect, test as base, type Page } from '@playwright/test';

/** Requests the app sent to the API, newest last. */
export interface Call {
  method: string;
  path: string;
  body: any;
}

export const daysAgo = (n: number, hour = 8) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

const step = (id: string, name: string, over = {}) => ({
  id, name, description: '', duration: 3, cue: 'single-chime', type: 'work', stepFormat: 'duration',
  sets: 1, reps: 1, repPace: 3, audioPath: null, hasLegacyAudio: false, ...over,
});

export const bootstrap = () => ({
  profile: { id: 'u1', name: 'Ann Lee', email: 'ann@example.com', isPro: false, avatarId: 'flow' },
  routines: [
    {
      id: 'r1', templateId: null, name: 'Evening flow', description: '', category: 'Sleep', lastExecuted: null, tickingSoundEnabled: true, createdAt: daysAgo(20),
      steps: [step('s1', 'Breathe'), step('s2', 'Hold', { type: 'rest', duration: 200 }), step('s3', 'Stretch')],
      checklist: [{ id: 'c1', label: 'Lights low', checked: false }],
    },
  ],
  checklist: [] as unknown[],
  history: [0, 1, 8].map((n) => ({ id: `h${n}`, routineName: 'Evening flow', timestamp: '', createdAt: daysAgo(n, 0), durationMinutes: 10 + n, completionRate: 100 })),
  historyTotals: null as unknown,
  reminders: null as unknown,
  legacyAudioCount: 0,
});

interface Fixtures {
  /** Change before `open()` to start from other data */
  data: ReturnType<typeof bootstrap>;
  calls: Call[];
  /** Public key for push; null means the server cannot send notifications */
  push: { key: string | null };
  open: (path: string) => Promise<void>;
}

export const test = base.extend<Fixtures>({
  data: async ({}, use) => use(bootstrap()),
  calls: async ({}, use) => use([]),
  push: async ({}, use) => use({ key: null }),
  open: async ({ page, data, calls, push }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));

    await page.addInitScript(() => {
      const session = {
        access_token: 'token', refresh_token: 'r', token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 360000,
        user: { id: 'u1', email: 'ann@example.com', user_metadata: {} },
      };
      if (!sessionStorage.getItem('seeded')) localStorage.setItem('sb-auth-auth-token', JSON.stringify(session));
      sessionStorage.setItem('seeded', '1');
    });

    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    await page.route('https://auth.test/**', (route) => route.fulfill({ status: 200, headers, json: {} }));
    await page.route('https://api.test/**', (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const method = request.method();
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const body = request.postData() ? request.postDataJSON() : null;
      calls.push({ method, path, body });
      let json: unknown = {};
      if (path === '/v1/bootstrap') json = data;
      else if (path === '/v1/push/config') json = { publicKey: push.key };
      else if (method === 'PUT' && /^\/v1\/routines\/[^/]+$/.test(path)) json = { routine: { ...body, id: path.split('/').pop(), createdAt: daysAgo(0) } };
      else if (method === 'PUT' && path.startsWith('/v1/reminders/')) json = { reminder: { ...body, routineId: path.split('/').pop() } };
      return route.fulfill({ status: 200, headers, json });
    });

    await use(async (path) => {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
    });
    expect(problems, 'errors thrown on the page').toEqual([]);
  },
});

export { expect };

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
