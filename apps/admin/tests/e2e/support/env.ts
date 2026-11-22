import { E2E_BFF_KEYS, e2eDatabaseUrl } from '@mm/test-utils';

/** Shared by the Playwright config (web servers) and the tests (direct API sign-in). */
export const ADMIN_PORT = 3101;
export const API_PORT = 4101;
export const API_URL = `http://localhost:${API_PORT}`;
export const ADMIN_URL = `http://localhost:${ADMIN_PORT}`;
export const BFF_KEY_ADMIN = E2E_BFF_KEYS.admin;

export const E2E_DATABASE_NAME = 'mm_admin_e2e';
export const E2E_DATABASE_URL = e2eDatabaseUrl(E2E_DATABASE_NAME);

/**
 * Test-only accounts created by global-setup in the throwaway database.
 * Separate accounts per purpose: the API's per-account login limit (5 per 15 min) is real, so shared
 * sessions are saved once (setup project) and tests that sign in or out use their own account.
 */
export const TEST_ADMINS = {
  owner: {
    email: 'owner.e2e@example.test',
    name: 'Owner E2E',
    role: 'owner',
    password: 'e2e owner password for tests',
  },
  viewer: {
    email: 'viewer.e2e@example.test',
    name: 'Viewer E2E',
    role: 'viewer',
    password: 'e2e viewer password for tests',
  },
  signer: {
    email: 'signer.e2e@example.test',
    name: 'Signer E2E',
    role: 'owner',
    password: 'e2e signer password for tests',
  },
  leaver: {
    email: 'leaver.e2e@example.test',
    name: 'Leaver E2E',
    role: 'owner',
    password: 'e2e leaver password for tests',
  },
  revoked: {
    email: 'revoked.e2e@example.test',
    name: 'Revoked E2E',
    role: 'owner',
    password: 'e2e revoked password for tests',
  },
} as const;

export const STORAGE_STATE = {
  owner: 'playwright/.auth/owner.json',
  viewer: 'playwright/.auth/viewer.json',
} as const;
