import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import {
  ADMIN_PORT,
  ADMIN_URL,
  API_PORT,
  API_URL,
  BFF_KEY_ADMIN,
  BFF_KEY_STOREFRONT,
  E2E_DATABASE_URL,
  signingKeys,
} from './tests/e2e/support/env';

const keys = signingKeys();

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
    {
      // Started directly with node: `pnpm exec` doesn't forward the stop signal on Linux.
      command: `node ${resolve(import.meta.dirname, '../api/dist/main.js')}`,
      url: `${API_URL}/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
      env: {
        APP_ENV: 'test',
        PORT: String(API_PORT),
        LOG_LEVEL: 'warn',
        DATABASE_URL: E2E_DATABASE_URL,
        BFF_KEY_ADMIN,
        BFF_KEY_STOREFRONT,
        JOBS_TICK_SECRET: 'e2e-jobs-tick-secret-0123456789abcdef',
        OTP_HMAC_SECRET: 'e2e-otp-hmac-secret-0123456789abcdef-xyz',
        JWT_ADMIN_PRIVATE_KEY: keys.privateKey,
        JWT_ADMIN_PUBLIC_KEY: keys.publicKey,
        ADMIN_LOGIN_EMAIL_OTP: 'disabled',
        SWAGGER_ENABLED: 'false',
      },
    },
    {
      command: `node node_modules/next/dist/bin/next start --port ${ADMIN_PORT}`,
      url: `${ADMIN_URL}/login`,
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
      env: { API_URL, BFF_KEY_ADMIN },
    },
  ],
});
