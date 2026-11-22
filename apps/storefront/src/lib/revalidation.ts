import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/** Refresh requests older (or further in the future) than this are refused as replays. */
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
export const MAX_BODY_BYTES = 16 * 1024;

/** Cache tags the API may name: "site", "home", "catalog", "product:<slug>", "category:<path>". */
const tagSchema = z
  .string()
  .max(300)
  .regex(
    /^(site|home|catalog|shipping|product:[a-z0-9-]+|category:[a-z0-9-]+(\/[a-z0-9-]+){0,2})$/,
  );
const bodySchema = z.object({ tags: z.array(tagSchema).min(1).max(200) }).strict();

/** HMAC-SHA256 (hex) of `${timestamp}.${body}` — the same scheme the API signs with. */
export function signRefresh(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export type RefreshCheck =
  { ok: true; tags: string[] } | { ok: false; status: 400 | 401; reason: string };

/**
 * Accepts a refresh only when it is signed with the shared secret, recent, and names known tags.
 * Every failure looks the same to the caller apart from its status.
 */
export function checkRefresh(
  secret: string,
  input: { timestamp: string | null; signature: string | null; body: string },
  now = Date.now(),
): RefreshCheck {
  const { timestamp, signature, body } = input;
  if (
    !timestamp ||
    !/^\d{13}$/.test(timestamp) ||
    !signature ||
    !/^[0-9a-f]{64}$/.test(signature)
  ) {
    return { ok: false, status: 401, reason: 'missing or malformed signature' };
  }
  if (Math.abs(now - Number(timestamp)) > MAX_CLOCK_SKEW_MS) {
    return { ok: false, status: 401, reason: 'stale timestamp' };
  }
  const expected = Buffer.from(signRefresh(secret, timestamp, body), 'hex');
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) {
    return { ok: false, status: 401, reason: 'bad signature' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, status: 400, reason: 'body is not JSON' };
  }
  const result = bodySchema.safeParse(parsed);
  if (!result.success) return { ok: false, status: 400, reason: 'unknown tags' };
  return { ok: true, tags: [...new Set(result.data.tags)] };
}
