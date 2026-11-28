import { describe, expect, it } from 'vitest';
import { safeNextPath, secondsUntilExpiry, sessionCookies } from './session-cookies';

const base64url = (value: string) =>
  btoa(value).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const tokenExpiringAt = (exp: number) => `header.${base64url(JSON.stringify({ exp }))}.signature`;

describe('session helpers', () => {
  it('reads the expiry of a token without verifying it', () => {
    const now = Math.floor(Date.now() / 1000);
    expect(secondsUntilExpiry(tokenExpiringAt(now + 120))).toBeGreaterThan(110);
    expect(secondsUntilExpiry(undefined)).toBe(0);
    expect(secondsUntilExpiry('garbage')).toBe(0);
  });

  it('only allows same-app paths after sign-in', () => {
    expect(safeNextPath('/account/orders?page=2')).toBe('/account/orders?page=2');
    expect(safeNextPath('//evil.example')).toBe('/');
    expect(safeNextPath('/\\evil.example')).toBe('/');
    expect(safeNextPath('https://evil.example', '/account')).toBe('/account');
    expect(safeNextPath(null)).toBe('/');
    // Browsers strip tabs and newlines, which would turn these into "//evil.example".
    expect(safeNextPath('/\t/evil.example')).toBe('/');
    expect(safeNextPath('/\n/evil.example')).toBe('/');
    expect(safeNextPath('/\r\n/evil.example', '/account')).toBe('/account');
    expect(safeNextPath('/account\\..\\..\\evil')).toBe('/');
    expect(safeNextPath('/a/../account#reviews')).toBe('/account#reviews');
    expect(safeNextPath('/%2F%2Fevil.example')).toBe('/%2F%2Fevil.example');
  });

  it('writes httpOnly Secure cookies and expires every session cookie on clear', () => {
    const jar = new Map<string, { value: string; options: Record<string, unknown> }>();
    const store = {
      set: (name: string, value: string, options: object) =>
        jar.set(name, { value, options: { ...options } }),
    };
    const cookies = sessionCookies(
      { access: '__Host-a', refresh: '__Host-r', extra: ['__Host-x'] },
      'lax',
    );
    cookies.write(store, {
      accessToken: 'at',
      accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      refreshToken: 'rt',
      refreshTokenExpiresAt: new Date(Date.now() + 120_000).toISOString(),
    });
    expect(jar.get('__Host-a')).toMatchObject({
      value: 'at',
      options: { httpOnly: true, secure: true, sameSite: 'lax', path: '/' },
    });
    expect(jar.get('__Host-r')?.value).toBe('rt');

    cookies.clear(store);
    for (const name of ['__Host-a', '__Host-r', '__Host-x']) {
      expect(jar.get(name)).toMatchObject({ value: '', options: { maxAge: 0, secure: true } });
    }
  });
});
