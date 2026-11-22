import { defineConfig, devices } from '@playwright/test';
import { apiWebServer } from '@mm/test-utils';
import {
  ADMIN_PORT,
  ADMIN_URL,
  API_PORT,
  API_URL,
  BFF_KEY_ADMIN,
  E2E_DATABASE_URL,
} from './tests/e2e/support/env';

/**
 * Admin end-to-end checks against production builds of the admin app and the API, on a throwaway
 * database prepared by global-setup (docs/PLAN.md §5.11, §13).
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 20_000,
  globalTimeout: 10 * 60_000,
  expect: { timeout: 5_000 },
  globalSetup: './tests/e2e/support/global-setup.ts',
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: ADMIN_URL,
    trace: 'retain-on-failure',
    navigationTimeout: 15_000,
  },
  projects: [
    // Signs the shared accounts in once (after the web servers are up) and saves their sessions.
    { name: 'setup', testMatch: /auth\.setup\.ts$/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
  webServer: [
    apiWebServer({
      port: API_PORT,
      databaseUrl: E2E_DATABASE_URL,
      env: { ADMIN_LOGIN_EMAIL_OTP: 'disabled', ADMIN_APP_URL: ADMIN_URL },
    }),
    {
      command: `node node_modules/next/dist/bin/next start --port ${ADMIN_PORT}`,
      url: `${ADMIN_URL}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
      env: { API_URL, BFF_KEY_ADMIN, MEDIA_ORIGINS: API_URL },
    },
  ],
});
