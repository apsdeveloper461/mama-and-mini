import { generateKeyPairSync } from 'node:crypto';

/** Shared by the Playwright config (web servers) and the tests (direct API sign-in). */
export const ADMIN_PORT = 3101;
export const API_PORT = 4101;
export const API_URL = `http://localhost:${API_PORT}`;
export const ADMIN_URL = `http://localhost:${ADMIN_PORT}`;
export const BFF_KEY_ADMIN = 'e2e-admin-bff-key-0123456789abcdef-xyz';
export const BFF_KEY_STOREFRONT = 'e2e-storefront-bff-key-0123456789abcdef';

const serverUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/mama_and_mini';
const e2eUrl = new URL(serverUrl);
e2eUrl.pathname = '/mm_admin_e2e';
export const SERVER_DATABASE_URL = serverUrl;
export const E2E_DATABASE_URL = e2eUrl.toString();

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

let keys: { privateKey: string; publicKey: string } | undefined;

/** Fresh signing keys per test run (never committed). */
export function signingKeys() {
  keys ??= generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  return keys;
}
