import { createHash, randomBytes } from 'node:crypto';
import { connect } from '@mm/test-utils';
import { E2E_DATABASE_URL } from './env';

/**
 * Stands in for "open the link in your email": stores a single-use token for a test customer the
 * same way the API does (hash only) and returns the raw token for the link.
 */
export async function emailedToken(
  email: string,
  purpose: 'customer_email_verify' | 'customer_password_reset',
): Promise<string> {
  const token = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(token).digest('hex');
  const db = connect(E2E_DATABASE_URL);
  await db`
    INSERT INTO auth_tokens (id, purpose, subject_id, token_hash, metadata, expires_at)
    SELECT gen_random_uuid(), ${purpose}, id, ${hash}, jsonb_build_object('email', email),
           now() + interval '30 minutes'
      FROM customers WHERE email = ${email}`;
  await db.end();
  return token;
}
