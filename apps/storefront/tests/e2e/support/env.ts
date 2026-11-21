import { E2E_BFF_KEYS, e2eDatabaseUrl } from '@mm/test-utils';

/** Shared by the Playwright config (web servers) and the tests. */
export const STOREFRONT_PORT = 3100;
export const API_PORT = 4102;
export const API_URL = `http://localhost:${API_PORT}`;
export const BFF_KEY_STOREFRONT = E2E_BFF_KEYS.storefront;

export const E2E_DATABASE_NAME = 'mm_storefront_e2e';
export const E2E_DATABASE_URL = e2eDatabaseUrl(E2E_DATABASE_NAME);

/** Test-only customers created by global-setup; one per purpose so tests never share state. */
export const TEST_CUSTOMERS = {
  returning: {
    email: 'returning.e2e@example.test',
    name: 'Sana Returning',
    password: 'e2e returning password',
  },
  resetter: {
    email: 'resetter.e2e@example.test',
    name: 'Hina Reset',
    password: 'e2e old password',
  },
  verifier: {
    email: 'verifier.e2e@example.test',
    name: 'Amna Verify',
    password: 'e2e verify password',
  },
} as const;
