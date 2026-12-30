import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests of the main flows, against a production build and a mocked
 * API (e2e/app.ts). Nothing real is contacted. Run with `npm run test:e2e`
 * (once, before the first run: `npx playwright install chromium`).
 */
const PORT = 4174;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts', // not *.test.ts, which Vitest would pick up
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    serviceWorkers: 'block', // so every request reaches the mocks
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npx vite build --outDir node_modules/.e2e-dist --emptyOutDir && npx vite preview --outDir node_modules/.e2e-dist --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 90_000,
    // These win over .env.local, so tests never touch a real project.
    env: {
      VITE_SUPABASE_URL: 'https://auth.test',
      VITE_SUPABASE_ANON_KEY: 'test',
      VITE_API_URL: 'https://api.test',
      VITE_POSTHOG_KEY: '',
      VITE_POSTHOG_PROJECT_TOKEN: '',
    },
  },
});
