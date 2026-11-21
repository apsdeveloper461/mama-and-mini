import type { BrowserContext } from '@playwright/test';
import { API_URL, BFF_KEY_ADMIN, TEST_ADMINS } from './env';

type Tokens = {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

/**
 * Signs a test admin in through the API (email verification is off for this run) and puts the
 * session into the browser exactly as the admin app would: __Host- httpOnly, Secure, Strict.
 */
export async function signInAs(
  context: BrowserContext,
  who: keyof typeof TEST_ADMINS,
): Promise<void> {
  const admin = TEST_ADMINS[who];
  const response = await fetch(`${API_URL}/v1/admin/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-mm-bff-key': BFF_KEY_ADMIN },
    body: JSON.stringify({ email: admin.email, password: admin.password }),
  });
  if (!response.ok)
    throw new Error(`Test sign-in failed: ${response.status} ${await response.text()}`);
  const body = (await response.json()) as { step: 'session'; tokens: Tokens };
  if (body.step !== 'session')
    throw new Error('Expected email verification to be disabled for e2e');

  const cookie = {
    domain: 'localhost',
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'Strict' as const,
  };
  await context.addCookies([
    {
      ...cookie,
      name: '__Host-mma_at',
      value: body.tokens.accessToken,
      expires: Date.parse(body.tokens.accessTokenExpiresAt) / 1000,
    },
    {
      ...cookie,
      name: '__Host-mma_rt',
      value: body.tokens.refreshToken,
      expires: Date.parse(body.tokens.refreshTokenExpiresAt) / 1000,
    },
  ]);
}
