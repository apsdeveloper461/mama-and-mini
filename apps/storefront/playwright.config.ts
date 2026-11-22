import { rmSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { apiWebServer } from '@mm/test-utils';
import {
  API_PORT,
  API_URL,
  BFF_KEY_STOREFRONT,
  E2E_DATABASE_URL,
  REVALIDATE_SECRET,
  STOREFRONT_PORT,
} from './tests/e2e/support/env';

// Every run gets a fresh database, so data the storefront cached in an earlier run (product and
// city ids) must go before its server starts; Playwright starts web servers before global setup.
// Test workers load this file too, so only the runner clears it.
if (!process.env.TEST_WORKER_INDEX) {
  rmSync('.next/cache/fetch-cache', { recursive: true, force: true });
}

/**
 * Responsive, accessibility and interaction checks against production builds of the storefront and
 * the API, on a throwaway database prepared by global-setup (docs/PLAN.md §5.11, §13).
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
    baseURL: `http://localhost:${STOREFRONT_PORT}`,
    trace: 'retain-on-failure',
    navigationTimeout: 15_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    apiWebServer({
      port: API_PORT,
      databaseUrl: E2E_DATABASE_URL,
      env: {
        ADMIN_LOGIN_EMAIL_OTP: 'disabled',
        // Publishing in the tests refreshes the storefront straight away, as in production.
        STOREFRONT_REVALIDATE_URL: `http://localhost:${STOREFRONT_PORT}/api/revalidate`,
        REVALIDATE_SECRET,
      },
    }),
    {
      // Run Next.js directly: `pnpm exec` doesn't forward the stop signal on Linux, so teardown hangs.
      command: `node node_modules/next/dist/bin/next start --port ${STOREFRONT_PORT}`,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
      url: `http://localhost:${STOREFRONT_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { API_URL, BFF_KEY_STOREFRONT, REVALIDATE_SECRET },
    },
  ],
});
