import { createHash, timingSafeEqual } from 'node:crypto';

/** Constant-time string comparison (hashing first makes lengths equal). */
export function secureCompare(a: string | undefined, b: string): boolean {
  if (a === undefined) return false;
  const left = createHash('sha256').update(a).digest();
  const right = createHash('sha256').update(b).digest();
  return timingSafeEqual(left, right);
}
