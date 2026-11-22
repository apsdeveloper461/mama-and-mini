import { generateKeyPairSync } from 'node:crypto';
import 'reflect-metadata';

process.env.APP_ENV = 'test';
process.env.BFF_KEY_STOREFRONT = 'test-storefront-bff-key-0123456789abcdef';
process.env.BFF_KEY_ADMIN = 'test-admin-bff-key-0123456789abcdef-xyz';
process.env.JOBS_TICK_SECRET = 'test-jobs-tick-secret-0123456789abcdef';
process.env.SWAGGER_ENABLED = 'false';
// Lazy connection: only tests that query the database (test/db) ever connect.
process.env.DATABASE_URL ??=
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/mama_and_mini';
process.env.OTP_HMAC_SECRET = 'test-otp-hmac-secret-0123456789abcdef-xyz';
process.env.ADMIN_LOGIN_EMAIL_OTP ??= 'enabled';
delete process.env.RESEND_API_KEY;

// Fresh signing keys per run; nothing in the repo can mint admin or customer tokens.
for (const audience of ['ADMIN', 'CUSTOMER']) {
  const pair = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  process.env[`JWT_${audience}_PRIVATE_KEY`] = pair.privateKey;
  process.env[`JWT_${audience}_PUBLIC_KEY`] = pair.publicKey;
}

delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
