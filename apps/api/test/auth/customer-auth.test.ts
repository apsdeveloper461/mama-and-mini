import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { authTokens, customerSessions, customers } from '../../src/database/schema';
import { CUSTOMER_AUTH_POLICY } from '../../src/modules/auth/customer-auth.service';
import { EMAIL_SENDER, type MemoryEmailSender } from '../../src/modules/email/email.module';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');
const PASSWORD = 'a lovely long password';

type Session = {
  tokens: { accessToken: string; refreshToken: string };
  customer: { id: string; email: string; emailVerified: boolean; phone: string | null };
};

describe.runIf(available)('customer accounts (PLAN §10.1, §10.3)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let emails: MemoryEmailSender;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;

  const store = (method: 'get' | 'post', path: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('user-agent', 'vitest');
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  async function register(email: string, overrides: Record<string, unknown> = {}) {
    const response = await store('post', '/v1/store/auth/register')
      .send({ name: 'Ayesha Khan', email, phone: '0300 1234567', password: PASSWORD, ...overrides })
      .expect(201);
    return response.body as Session;
  }

  /** Account emails leave through the jobs outbox right after the response. */
  async function emailedLink(to: string, path: string, after = 0): Promise<string> {
    let token = '';
    await vi.waitFor(
      () => {
        const message = emails.sent.slice(after).findLast((m) => m.to === to);
        const match = new RegExp(`${path}\\?token=([a-f0-9]+)`).exec(message?.text ?? '');
        expect(match).not.toBeNull();
        token = match![1]!;
      },
      { timeout: 5_000, interval: 50 },
    );
    return token;
  }

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp();
    db = app.get(DATABASE);
    emails = app.get(EMAIL_SENDER);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('registers, signs in at once and confirms the email from the emailed link', async () => {
    const session = await register('Ayesha@Example.com');
    expect(session.customer).toMatchObject({
      email: 'ayesha@example.com',
      emailVerified: false,
      phone: '+923001234567',
    });

    const me = await store('get', '/v1/me').set(bearer(session.tokens.accessToken)).expect(200);
    expect(me.body.email).toBe('ayesha@example.com');

    const token = await emailedLink('ayesha@example.com', '/account/verify-email');
    const [stored] = await db.select().from(authTokens).where(eq(authTokens.subjectId, me.body.id));
    expect(stored?.tokenHash).not.toBe(token); // only the hash is stored

    await store('post', '/v1/store/auth/verify-email').send({ token }).expect(204);
    // Opening the link again (or a mail scanner opening it first) is harmless.
    await store('post', '/v1/store/auth/verify-email').send({ token }).expect(204);
    const after = await store('get', '/v1/me').set(bearer(session.tokens.accessToken)).expect(200);
    expect(after.body.emailVerified).toBe(true);
  });

  it('rejects a taken email (any case), invalid phones and weak passwords with field errors', async () => {
    await register('taken@example.com');
    const taken = await store('post', '/v1/store/auth/register')
      .send({ name: 'Sana', email: 'TAKEN@example.com', phone: '03001234567', password: PASSWORD })
      .expect(409);
    expect(taken.body.errors[0]).toMatchObject({ path: 'email', code: 'email_taken' });

    const phone = await store('post', '/v1/store/auth/register')
      .send({ name: 'Sana', email: 'sana@example.com', phone: '12345', password: PASSWORD })
      .expect(400);
    expect(phone.body.errors.map((e: { path: string }) => e.path)).toContain('phone');

    const weak = await store('post', '/v1/store/auth/register')
      .send({ name: 'Sana', email: 'sana@example.com', phone: '03001234567', password: 'password' })
      .expect(400);
    expect(weak.body.errors[0]).toMatchObject({ path: 'password', code: 'weak_password' });

    await store('post', '/v1/store/auth/register')
      .send({
        name: 'Sana',
        email: 'sana@example.com',
        phone: '03001234567',
        password: PASSWORD,
        role: 'owner',
      })
      .expect(400);
  });

  it('signs in with the same answer for a wrong password and an unknown email', async () => {
    await register('login@example.com');
    const wrong = await store('post', '/v1/store/auth/login')
      .send({ email: 'login@example.com', password: 'not the password' })
      .expect(401);
    const unknown = await store('post', '/v1/store/auth/login')
      .send({ email: 'nobody@example.com', password: 'not the password' })
      .expect(401);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body.detail).toBe(wrong.body.detail);

    const ok = await store('post', '/v1/store/auth/login')
      .send({ email: 'LOGIN@example.com', password: PASSWORD })
      .expect(200);
    expect(ok.body.customer.email).toBe('login@example.com');
  });

  it('pauses sign-in after repeated wrong passwords', async () => {
    await register('locked@example.com');
    for (let i = 0; i < CUSTOMER_AUTH_POLICY.passwordFailuresBeforeLock; i += 1) {
      await store('post', '/v1/store/auth/login')
        .send({ email: 'locked@example.com', password: `wrong ${i}` })
        .expect(401);
    }
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
    const locked = await store('post', '/v1/store/auth/login')
      .send({ email: 'locked@example.com', password: PASSWORD })
      .expect(423);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
    expect(locked.headers['retry-after']).toBeDefined();
  });

  it('rotates refresh tokens and revokes the session when a rotated token is reused', async () => {
    const session = await register('rotate@example.com');
    const first = await store('post', '/v1/store/auth/refresh')
      .send({ refreshToken: session.tokens.refreshToken })
      .expect(200);
    expect(first.body.refreshToken).not.toBe(session.tokens.refreshToken);

    // Inside the grace window a parallel request with the old token still gets an access token.
    const parallel = await store('post', '/v1/store/auth/refresh')
      .send({ refreshToken: session.tokens.refreshToken })
      .expect(200);
    expect(parallel.body.refreshToken).toBeNull();

    await db
      .update(customerSessions)
      .set({ rotatedAt: sql`now() - interval '1 minute'` })
      .where(eq(customerSessions.customerId, session.customer.id));
    await store('post', '/v1/store/auth/refresh')
      .send({ refreshToken: session.tokens.refreshToken })
      .expect(401);
    await store('post', '/v1/store/auth/refresh')
      .send({ refreshToken: first.body.refreshToken })
      .expect(401);
    await store('get', '/v1/me').set(bearer(first.body.accessToken)).expect(401);
  });

  it('signs out by revoking the session', async () => {
    const session = await register('logout@example.com');
    await store('post', '/v1/store/auth/logout')
      .send({ refreshToken: session.tokens.refreshToken })
      .expect(204);
    await store('get', '/v1/me').set(bearer(session.tokens.accessToken)).expect(401);
  });

  it('resets a password from a single-use link and signs out other devices', async () => {
    const session = await register('reset@example.com');
    await emailedLink('reset@example.com', '/account/verify-email');

    const before = emails.sent.length;
    await store('post', '/v1/store/auth/password/forgot')
      .send({ email: 'nobody-here@example.com' })
      .expect(202);
    await store('post', '/v1/store/auth/password/forgot')
      .send({ email: 'reset@example.com' })
      .expect(202);
    const token = await emailedLink('reset@example.com', '/account/reset-password', before);
    expect(emails.sent.slice(before).some((m) => m.to === 'nobody-here@example.com')).toBe(false);

    const weak = await store('post', '/v1/store/auth/password/reset')
      .send({ token, password: 'password' })
      .expect(400);
    expect(weak.body.errors[0].code).toBe('weak_password');

    const reset = await store('post', '/v1/store/auth/password/reset')
      .send({ token, password: 'a brand new password' })
      .expect(200);
    expect(reset.body.customer.emailVerified).toBe(true);
    await store('get', '/v1/me').set(bearer(session.tokens.accessToken)).expect(401);
    await store('get', '/v1/me').set(bearer(reset.body.tokens.accessToken)).expect(200);

    await store('post', '/v1/store/auth/password/reset')
      .send({ token, password: 'another new password' })
      .expect(401);
    await store('post', '/v1/store/auth/login')
      .send({ email: 'reset@example.com', password: 'a brand new password' })
      .expect(200);
    await vi.waitFor(() =>
      expect(emails.last('reset@example.com')?.subject).toBe(
        'Your Mama & Mini password was changed',
      ),
    );
  });

  it('keeps customer and admin tokens apart', async () => {
    const session = await register('apart@example.com');
    await request(app.getHttpServer())
      .get('/v1/admin/auth/me')
      .set('x-mm-bff-key', ADMIN_KEY)
      .set(bearer(session.tokens.accessToken))
      .expect(401);
    await store('get', '/v1/me').expect(401);
    await store('get', '/v1/me').set(bearer('not-a-token')).expect(401);
  });

  it('turns away disabled accounts, including sessions already open', async () => {
    const session = await register('disabled@example.com');
    await db
      .update(customers)
      .set({ status: 'disabled' })
      .where(eq(customers.id, session.customer.id));
    await store('get', '/v1/me').set(bearer(session.tokens.accessToken)).expect(401);
    const login = await store('post', '/v1/store/auth/login')
      .send({ email: 'disabled@example.com', password: PASSWORD })
      .expect(403);
    expect(login.body.code).toBe('ACCOUNT_DISABLED');
    await store('post', '/v1/store/auth/refresh')
      .send({ refreshToken: session.tokens.refreshToken })
      .expect(401);
  });
});
