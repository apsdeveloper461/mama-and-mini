import { hash, verify } from '@node-rs/argon2';

/**
 * argon2id with the OWASP baseline (19 MiB, 2 iterations, 1 lane) — docs/PLAN.md §10.1.
 * Algorithm 2 = Argon2id in @node-rs/argon2.
 */
const OPTIONS = { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(hashed: string, password: string): Promise<boolean> {
  try {
    return await verify(hashed, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/** Spends the same time as a real check when the account doesn't exist (no timing oracle). */
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('mama-and-mini-timing-equaliser');
  await verifyPassword(await dummyHash, password);
}

const COMMON = new Set([
  'password',
  'password123',
  'password1234',
  '123456789012',
  'qwertyuiop12',
  'iloveyou1234',
  'pakistan1234',
  'pakistanzindabad',
  'mamaandmini',
  'mamaandmini123',
  'welcome12345',
  'admin1234567',
  'letmein12345',
  'abcdefghijkl',
]);

/** Returns a reason when a password is unacceptable, or null when it's fine. */
export function passwordProblem(password: string, email: string): string | null {
  const normalised = password.toLowerCase();
  if (COMMON.has(normalised) || /^(.)\1+$/.test(password)) {
    return 'This password is too common. Try a longer phrase.';
  }
  const local = email.split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 4 && normalised.includes(local)) {
    return "Don't include your email address in your password.";
  }
  return null;
}
