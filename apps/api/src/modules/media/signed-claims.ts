import { AppError } from '../../common/errors/app-error';
import { equalHex, hmac } from '../auth/crypto';

/**
 * Small signed, expiring tokens that say "this browser may finish this upload" — the object key and
 * owner are inside, so a token can't be pointed at anything else. `purpose` separates token kinds.
 */
export function signClaim<T extends { exp: number }>(secret: string, purpose: string, claim: T) {
  const payload = Buffer.from(JSON.stringify(claim)).toString('base64url');
  return `${payload}.${hmac(secret, `${purpose}:${payload}`)}`;
}

export function verifyClaim<T extends { exp: number }>(
  secret: string,
  purpose: string,
  token: string,
  messages: { invalid: string; expired: string },
): T {
  const [payload, signature] = token.split('.');
  const expected = payload ? hmac(secret, `${purpose}:${payload}`) : '';
  if (!payload || !signature || !equalHex(expected, signature)) {
    throw new AppError('TOKEN_INVALID', messages.invalid);
  }
  const claim = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T;
  if (claim.exp < Date.now()) throw new AppError('TOKEN_INVALID', messages.expired);
  return claim;
}
