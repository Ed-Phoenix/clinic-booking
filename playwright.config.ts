import { defineConfig, devices } from '@playwright/test';

/*
 * End-to-end tests: a real browser against the dev server and a real
 * PostgreSQL (Docker locally, a service container in CI). The database is
 * reset to the demo data before every run (see global-setup.ts).
 */
const port = 4321;

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    locale: 'es-MX',
    trace: 'retain-on-failure',
  },
  projects: [
    // Signs in once and saves the session cookie for the panel tests.
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
