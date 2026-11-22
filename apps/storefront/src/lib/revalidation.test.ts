import { describe, expect, it, vi } from 'vitest';
import { checkRefresh, signRefresh } from './revalidation';

vi.mock('server-only', () => ({}));

const secret = 'test-revalidate-secret-0123456789abcdef';
const now = 1_795_000_000_000;
const signed = (body: string, timestamp = String(now)) => ({
  timestamp,
  signature: signRefresh(secret, timestamp, body),
  body,
});

describe('checkRefresh', () => {
  it('accepts a fresh, signed request and de-duplicates its tags', () => {
    const body = JSON.stringify({ tags: ['home', 'catalog', 'product:muslin-swaddle', 'home'] });
    expect(checkRefresh(secret, signed(body), now)).toEqual({
      ok: true,
      tags: ['home', 'catalog', 'product:muslin-swaddle'],
    });
  });

  it('refuses a wrong secret, a changed body and old or missing timestamps', () => {
    const body = JSON.stringify({ tags: ['home'] });
    const request = signed(body);
    expect(checkRefresh('another-secret-0123456789abcdef-xyz', request, now).ok).toBe(false);
    expect(checkRefresh(secret, { ...request, body: '{"tags":["site"]}' }, now).ok).toBe(false);
    expect(checkRefresh(secret, signed(body, String(now - 6 * 60 * 1000)), now)).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(checkRefresh(secret, { ...request, timestamp: null }, now).ok).toBe(false);
    expect(checkRefresh(secret, { ...request, signature: 'nope' }, now).ok).toBe(false);
  });

  it('only revalidates known tag shapes', () => {
    for (const tags of [['/'], ['product:../../etc'], [], ['category:a/b/c/d']]) {
      expect(checkRefresh(secret, signed(JSON.stringify({ tags })), now)).toMatchObject({
        ok: false,
        status: 400,
      });
    }
    expect(
      checkRefresh(secret, signed(JSON.stringify({ tags: ['category:mini-world/baby-care'] })), now)
        .ok,
    ).toBe(true);
  });
});
