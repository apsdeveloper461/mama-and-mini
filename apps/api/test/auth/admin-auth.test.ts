import { generateKeyPairSync } from 'node:crypto';
import { Controller, Get } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { AdminRole } from '@mm/contracts';
import { eq } from 'drizzle-orm';
import { SignJWT, importPKCS8 } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { AdminAuth } from '../../src/common/security/auth.decorators';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { adminSessions, adminUsers, auditLogs } from '../../src/database/schema';
import { AdminInvitesService } from '../../src/modules/auth/admin-invites.service';
import { hashPassword } from '../../src/modules/auth/passwords';
import { EMAIL_SENDER, type MemoryEmailSender } from '../../src/modules/email/email.module';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');
const PASSWORD = 'correct horse battery staple';

@Controller('admin/probe-catalog')
class CatalogProbeController {
  @AdminAuth(['product:write'])
  @Get()
  ok() {
    return { ok: true };
  }
}

describe.runIf(available)('admin authentication (PLAN §10.2–10.4)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let emails: MemoryEmailSender;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;

  const http = () => request(app.getHttpServer());
  const admin = (method: 'get' | 'post', path: string) =>
    http()[method](path).set('x-mm-bff-key', ADMIN_KEY).set('user-agent', 'vitest');

  async function createAdmin(
    email: string,
    role: AdminRole = 'owner',
    status: 'active' | 'disabled' = 'active',
  ) {
    const [row] = await db
      .insert(adminUsers)
      .values({
        email,
        name: email.split('@')[0]!,
        role,
        status,
        passwordHash: await hashPassword(PASSWORD),
      })
      .returning();
    return row!;
  }

  function lastCode(to: string): string {
    const text = emails.last(to)?.text ?? '';
    const match = /\b(\d{6})\b/.exec(text);
    if (!match) throw new Error(`No code emailed to ${to}`);
    return match[1]!;
  }

  async function signIn(email: string) {
    const login = await admin('post', '/v1/admin/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    expect(login.body.step).toBe('verify');
    const verified = await admin('post', '/v1/admin/auth/login/verify')
      .send({
        challengeId: login.body.challengeId,
        bindingToken: login.body.bindingToken,
        code: lastCode(email),
      })
      .expect(200);
    return verified.body as { accessToken: string; refreshToken: string };
  }

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp({ controllers: [CatalogProbeController] });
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

  it('signs in with password + emailed code and returns the admin with permissions', async () => {
    await createAdmin('owner@example.com');
    const tokens = await signIn('owner@example.com');
    const me = await admin('get', '/v1/admin/auth/me')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({
      email: 'owner@example.com',
      role: 'owner',
      emailVerificationOnLogin: true,
    });
    expect(me.body.permissions).toContain('admin_user:manage');

    const [audit] = await db.select().from(auditLogs).where(eq(auditLogs.action, 'auth.login'));
    expect(audit?.actorDisplay).toBe('owner');
  });

  it('never stores the code or refresh token in plain text', async () => {
    await createAdmin('hashes@example.com');
    const tokens = await signIn('hashes@example.com');
    const sessions = await db.select().from(adminSessions);
    expect(JSON.stringify(sessions)).not.toContain(tokens.refreshToken);
  });

  it('gives the same answer for an unknown email and a wrong password', async () => {
    await createAdmin('known@example.com');
    const unknown = await admin('post', '/v1/admin/auth/login')
      .send({ email: 'nobody@example.com', password: PASSWORD })
      .expect(401);
    const wrong = await admin('post', '/v1/admin/auth/login')
      .send({ email: 'known@example.com', password: 'wrong password!' })
      .expect(401);
    expect(unknown.body.code).toBe('INVALID_CREDENTIALS');
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.body.detail).toBe(wrong.body.detail);
  });

  it('rejects the sign-in routes without the admin BFF key', async () => {
    await http()
      .post('/v1/admin/auth/login')
      .send({ email: 'x@example.com', password: 'x' })
      .expect(401);
    await http()
      .post('/v1/admin/auth/login')
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .send({ email: 'x@example.com', password: 'x' })
      .expect(401);
  });

  it('binds the code to the browser, limits attempts and makes it single use', async () => {
    await createAdmin('otp@example.com');
    const login = await admin('post', '/v1/admin/auth/login')
      .send({ email: 'otp@example.com', password: PASSWORD })
      .expect(200);
    const code = lastCode('otp@example.com');
    const body = {
      challengeId: login.body.challengeId,
      bindingToken: login.body.bindingToken,
      code,
    };

    const otherBrowser = await admin('post', '/v1/admin/auth/login/verify')
      .send({ ...body, bindingToken: 'x'.repeat(43) })
      .expect(401);
    expect(otherBrowser.body.code).toBe('OTP_INVALID');

    const wrongCode = code === '000000' ? '111111' : '000000';
    const wrong = await admin('post', '/v1/admin/auth/login/verify')
      .send({ ...body, code: wrongCode })
      .expect(401);
    expect(wrong.body.detail).toContain('4 tries left');

    await admin('post', '/v1/admin/auth/login/verify').send(body).expect(200);
    const replay = await admin('post', '/v1/admin/auth/login/verify').send(body).expect(401);
    expect(replay.body.code).toBe('OTP_INVALID');
  });

  it('invalidates a challenge after five wrong codes', async () => {
    await createAdmin('attempts@example.com');
    const login = await admin('post', '/v1/admin/auth/login')
      .send({ email: 'attempts@example.com', password: PASSWORD })
      .expect(200);
    const code = lastCode('attempts@example.com');
    const wrongCode = code === '000000' ? '111111' : '000000';
    const body = { challengeId: login.body.challengeId, bindingToken: login.body.bindingToken };
    for (let i = 0; i < 4; i++) {
      await admin('post', '/v1/admin/auth/login/verify')
        .send({ ...body, code: wrongCode })
        .expect(401);
    }
    const fifth = await admin('post', '/v1/admin/auth/login/verify')
      .send({ ...body, code: wrongCode })
      .expect(429);
    expect(fifth.body.code).toBe('OTP_ATTEMPTS_EXCEEDED');
    const correctTooLate = await admin('post', '/v1/admin/auth/login/verify')
      .send({ ...body, code })
      .expect(429);
    expect(correctTooLate.body.code).toBe('OTP_ATTEMPTS_EXCEEDED');
  });

  it('enforces the resend cooldown', async () => {
    await createAdmin('resend@example.com');
    const login = await admin('post', '/v1/admin/auth/login')
      .send({ email: 'resend@example.com', password: PASSWORD })
      .expect(200);
    const tooSoon = await admin('post', '/v1/admin/auth/login/resend')
      .send({ challengeId: login.body.challengeId, bindingToken: login.body.bindingToken })
      .expect(429);
    expect(tooSoon.body.code).toBe('OTP_RESEND_TOO_SOON');
    expect(Number(tooSoon.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('locks the account after five wrong passwords, even for the right one', async () => {
    const row = await createAdmin('lock@example.com');
    for (let i = 0; i < 5; i++) {
      await admin('post', '/v1/admin/auth/login')
        .send({ email: 'lock@example.com', password: `nope-${i}-wrong` })
        .expect(401);
    }
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
    const locked = await admin('post', '/v1/admin/auth/login')
      .send({ email: 'lock@example.com', password: PASSWORD })
      .expect(423);
    expect(locked.body.code).toBe('ACCOUNT_LOCKED');
    const [audit] = await db.select().from(auditLogs).where(eq(auditLogs.action, 'auth.lockout'));
    expect(audit?.entityId).toBe(row.id);
    expect(emails.last('lock@example.com')?.subject).toContain('paused');
  });

  it('refuses disabled accounts', async () => {
    await createAdmin('disabled@example.com', 'owner', 'disabled');
    const response = await admin('post', '/v1/admin/auth/login')
      .send({ email: 'disabled@example.com', password: PASSWORD })
      .expect(403);
    expect(response.body.code).toBe('ACCOUNT_DISABLED');
  });

  it('rotates refresh tokens, tolerates parallel use briefly and revokes on later reuse', async () => {
    await createAdmin('refresh@example.com');
    const first = await signIn('refresh@example.com');

    const rotated = await admin('post', '/v1/admin/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(200);
    expect(rotated.body.refreshToken).toBeTruthy();
    expect(rotated.body.refreshToken).not.toBe(first.refreshToken);

    const parallel = await admin('post', '/v1/admin/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(200);
    expect(parallel.body.refreshToken).toBeNull();
    expect(parallel.body.accessToken).toBeTruthy();

    // Outside the grace window, the old token is treated as stolen: the session is revoked.
    await db.update(adminSessions).set({ rotatedAt: new Date(Date.now() - 60_000) });
    const reuse = await admin('post', '/v1/admin/auth/refresh')
      .send({ refreshToken: first.refreshToken })
      .expect(401);
    expect(reuse.body.code).toBe('TOKEN_INVALID');
    await admin('post', '/v1/admin/auth/refresh')
      .send({ refreshToken: rotated.body.refreshToken })
      .expect(401);
    const me = await admin('get', '/v1/admin/auth/me')
      .set('authorization', `Bearer ${rotated.body.accessToken}`)
      .expect(401);
    expect(me.body.code).toBe('SESSION_EXPIRED');
  });

  it('logout ends the session immediately', async () => {
    await createAdmin('logout@example.com');
    const tokens = await signIn('logout@example.com');
    await admin('post', '/v1/admin/auth/logout')
      .send({ refreshToken: tokens.refreshToken })
      .expect(204);
    await admin('get', '/v1/admin/auth/me')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(401);
  });

  it('blocks a role from routes it has no permission for', async () => {
    await createAdmin('agent@example.com', 'order_agent');
    const agent = await signIn('agent@example.com');
    const denied = await admin('get', '/v1/admin/probe-catalog')
      .set('authorization', `Bearer ${agent.accessToken}`)
      .expect(403);
    expect(denied.body.code).toBe('FORBIDDEN');

    await createAdmin('catalog@example.com', 'catalog_manager');
    const catalog = await signIn('catalog@example.com');
    await admin('get', '/v1/admin/probe-catalog')
      .set('authorization', `Bearer ${catalog.accessToken}`)
      .expect(200);
  });

  it('applies a role change and disabling on the very next request', async () => {
    const row = await createAdmin('demoted@example.com', 'catalog_manager');
    const tokens = await signIn('demoted@example.com');
    await db.update(adminUsers).set({ role: 'viewer' }).where(eq(adminUsers.id, row.id));
    await admin('get', '/v1/admin/probe-catalog')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(403);
    await db.update(adminUsers).set({ status: 'disabled' }).where(eq(adminUsers.id, row.id));
    await admin('get', '/v1/admin/auth/me')
      .set('authorization', `Bearer ${tokens.accessToken}`)
      .expect(401);
  });

  it('rejects tokens signed with any other key, and tampered tokens', async () => {
    const owner = await createAdmin('forged@example.com');
    const otherKey = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    const forged = await new SignJWT({ sid: owner.id })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setSubject(owner.id)
      .setIssuer('mama-and-mini-api')
      .setAudience('admin')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(await importPKCS8(otherKey.privateKey, 'EdDSA'));
    await admin('get', '/v1/admin/auth/me').set('authorization', `Bearer ${forged}`).expect(401);

    const real = await signIn('forged@example.com');
    const [header, payload, signature] = real.accessToken.split('.');
    const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${payload}.`;
    await admin('get', '/v1/admin/auth/me').set('authorization', `Bearer ${unsigned}`).expect(401);
    // Flip one bit in the signature's first byte (R): always a different, invalid signature.
    const bytes = Buffer.from(signature!, 'base64url');
    bytes[0] = bytes[0]! ^ 0x01;
    const tampered = `${header}.${payload}.${bytes.toString('base64url')}`;
    await admin('get', '/v1/admin/auth/me').set('authorization', `Bearer ${tampered}`).expect(401);
  });

  it('fails closed when the code email cannot be sent', async () => {
    await createAdmin('mailfail@example.com');
    emails.failNext = true;
    const response = await admin('post', '/v1/admin/auth/login')
      .send({ email: 'mailfail@example.com', password: PASSWORD })
      .expect(503);
    expect(response.body.code).toBe('OTP_DELIVERY_FAILED');
    expect(response.body).not.toHaveProperty('challengeId');
  });

  it('accepts an invite once, with a password policy', async () => {
    const invites = app.get(AdminInvitesService);
    await invites.invite({
      email: 'new.agent@example.com',
      name: 'New Agent',
      role: 'order_agent',
      invitedBy: { id: null, display: 'Test' },
      validForHours: 72,
    });
    const link = /token=([^\s&]+)/.exec(emails.last('new.agent@example.com')?.text ?? '')?.[1];
    const token = decodeURIComponent(link!);

    const weak = await admin('post', '/v1/admin/auth/invites/accept')
      .send({ token, password: 'short' })
      .expect(400);
    expect(weak.body.code).toBe('VALIDATION_FAILED');
    const common = await admin('post', '/v1/admin/auth/invites/accept')
      .send({ token, password: 'password1234' })
      .expect(400);
    expect(common.body.code).toBe('VALIDATION_FAILED');

    await admin('post', '/v1/admin/auth/invites/accept')
      .send({ token, password: PASSWORD })
      .expect(204);
    await admin('post', '/v1/admin/auth/invites/accept')
      .send({ token, password: PASSWORD })
      .expect(401);
    await signIn('new.agent@example.com');
  });

  it('only bootstraps an Owner when none is active', async () => {
    const invites = app.get(AdminInvitesService);
    await expect(
      invites.bootstrapOwner('second.owner@example.com', 'Second'),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe.runIf(available)('admin authentication with email verification disabled', () => {
  let app: NestExpressApplication;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    process.env.ADMIN_LOGIN_EMAIL_OTP = 'disabled';
    app = await createTestApp();
    const db: Database = app.get(DATABASE);
    await db.insert(adminUsers).values({
      email: 'plain@example.com',
      name: 'Plain',
      role: 'viewer',
      status: 'active',
      passwordHash: await hashPassword(PASSWORD),
    });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    process.env.ADMIN_LOGIN_EMAIL_OTP = 'enabled';
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  it('signs in with a password alone and reports the setting', async () => {
    const login = await request(app.getHttpServer())
      .post('/v1/admin/auth/login')
      .set('x-mm-bff-key', ADMIN_KEY)
      .send({ email: 'plain@example.com', password: PASSWORD })
      .expect(200);
    expect(login.body.step).toBe('session');
    const me = await request(app.getHttpServer())
      .get('/v1/admin/auth/me')
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${login.body.tokens.accessToken}`)
      .expect(200);
    expect(me.body.emailVerificationOnLogin).toBe(false);
  });
});
