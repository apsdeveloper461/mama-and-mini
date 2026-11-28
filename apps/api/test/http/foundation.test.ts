import { Body, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createZodDto } from 'nestjs-zod';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';
import { AppError } from '../../src/common/errors/app-error';
import { RateLimit } from '../../src/common/rate-limit/rate-limit';
import {
  AdminAuth,
  CustomerAuth,
  Public,
  SecretAuth,
} from '../../src/common/security/auth.decorators';
import { ACCESS_TOKEN_VERIFIER, AccessTokenVerifier } from '../../src/common/security/principal';
import { runMigrations } from '../../src/database/migrate';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, JOBS_SECRET, STOREFRONT_KEY, createTestApp } from '../helpers/test-app';

class ProbeBody extends createZodDto(z.object({ email: z.email() }).strict()) {}

@Controller('probe')
class ProbeController {
  @Public() @Get('cached-read') cachedRead() {
    return { ok: true };
  }

  @Public() @Get('public') publicRoute() {
    return { ok: true };
  }

  @CustomerAuth() @Get('customer') customerRoute() {
    return { ok: true };
  }

  @Get('undecorated') undecorated() {
    return { leaked: true };
  }

  @Public() @Post('validate') validate(@Body() body: ProbeBody) {
    return body;
  }

  @Public() @RateLimit({ name: 'probe', limit: 2, windowSeconds: 60 }) @Get('limited') limited() {
    return { ok: true };
  }

  @Public() @Get('boom') boom() {
    throw new Error('database password is hunter2');
  }

  @Public() @Get('conflict') conflict() {
    throw new AppError('OUT_OF_STOCK', 'Only 2 left.');
  }
}

@Controller('admin/probe')
class AdminProbeController {
  @AdminAuth(['order:read']) @Get() read() {
    return { ok: true };
  }

  @Public() @Get('login-like') loginLike() {
    return { ok: true };
  }
}

@Controller('internal/probe')
class InternalProbeController {
  @SecretAuth('jobs') @Post() tick() {
    return { processed: 0 };
  }
}

const fakeVerifier: AccessTokenVerifier = {
  async verifyCustomer(token) {
    if (token === 'customer-token') return { kind: 'customer', customerId: 'c1', sessionId: 's1' };
    throw AppError.unauthenticated();
  },
  async verifyAdmin(token) {
    if (token === 'agent-token') {
      return {
        kind: 'admin',
        adminId: 'a1',
        name: 'Agent',
        sessionId: 's1',
        role: 'order_agent',
        permissions: ['order:read'],
      };
    }
    if (token === 'catalog-token') {
      return {
        kind: 'admin',
        adminId: 'a2',
        name: 'Catalog',
        sessionId: 's2',
        role: 'catalog_manager',
        permissions: ['product:read'],
      };
    }
    throw AppError.unauthenticated();
  },
};

// Rate limits are counted in Postgres, so even these HTTP basics need a migrated database.
describe.runIf(inject('databaseAvailable'))('API foundation (guards, errors, limits)', () => {
  let app: NestExpressApplication;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp({
      controllers: [ProbeController, AdminProbeController, InternalProbeController],
      overrides: [{ provide: ACCESS_TOKEN_VERIFIER, useValue: fakeVerifier }],
    });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  const http = () => request(app.getHttpServer());

  it('serves the health check with a request id', async () => {
    const res = await http().get('/v1/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-request-id']).toMatch(/^[A-Za-z0-9-]{8,}$/);
  });

  it('returns problem details for unknown routes', async () => {
    const res = await http().get('/v1/nope').expect(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    expect(res.body.requestId).toBeTruthy();
  });

  it('denies routes that forgot an auth decorator (fail closed)', async () => {
    const res = await http().get('/v1/probe/undecorated').expect(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
    expect(res.body).not.toHaveProperty('leaked');
  });

  it('requires the storefront BFF key and a valid token for customer routes', async () => {
    await http()
      .get('/v1/probe/customer')
      .set('authorization', 'Bearer customer-token')
      .expect(401);
    await http().get('/v1/probe/customer').set('x-mm-bff-key', STOREFRONT_KEY).expect(401);
    await http()
      .get('/v1/probe/customer')
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', 'Bearer customer-token')
      .expect(401);
    await http()
      .get('/v1/probe/customer')
      .set('x-mm-bff-key', STOREFRONT_KEY)
      .set('authorization', 'Bearer customer-token')
      .expect(200);
  });

  it('requires the admin BFF key on every /v1/admin route, even public ones', async () => {
    await http().get('/v1/admin/probe/login-like').expect(401);
    await http().get('/v1/admin/probe/login-like').set('x-mm-bff-key', STOREFRONT_KEY).expect(401);
    await http().get('/v1/admin/probe/login-like').set('x-mm-bff-key', ADMIN_KEY).expect(200);
  });

  it('enforces admin permissions loaded for the principal', async () => {
    const call = (token?: string) => {
      const req = http().get('/v1/admin/probe').set('x-mm-bff-key', ADMIN_KEY);
      return token ? req.set('authorization', `Bearer ${token}`) : req;
    };
    await call().expect(401);
    await call('customer-token').expect(401);
    const forbidden = await call('catalog-token').expect(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');
    await call('agent-token').expect(200);
  });

  it('authenticates internal routes with the shared secret only', async () => {
    await http().post('/v1/internal/probe').expect(401);
    await http().post('/v1/internal/probe').set('x-mm-secret', 'wrong').expect(401);
    await http().post('/v1/internal/probe').set('x-mm-secret', JOBS_SECRET).expect(201);
  });

  it('rejects unknown fields and invalid values with field errors', async () => {
    const res = await http()
      .post('/v1/probe/validate')
      .send({ email: 'not-an-email', role: 'owner' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    const paths = (res.body.errors as Array<{ path: string }>).map((e) => e.path);
    expect(paths).toContain('email');
    expect(res.body.errors.some((e: { code: string }) => e.code === 'unrecognized_keys')).toBe(
      true,
    );
  });

  it('rate limits with Retry-After', async () => {
    await http().get('/v1/probe/limited').expect(200);
    await http().get('/v1/probe/limited').expect(200);
    const res = await http().get('/v1/probe/limited').expect(429);
    expect(res.body.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('gives cached storefront reads their own bucket, but keeps per-shopper limits', async () => {
    // A BFF calling for everyone (no shopper IP) isn't held to one shopper's 300 a minute…
    for (let i = 0; i < 301; i++) {
      await http().get('/v1/probe/cached-read').set('x-mm-bff-key', STOREFRONT_KEY).expect(200);
    }
    // …but a forwarded shopper is, and a direct caller can't claim to be the server.
    const shopper = () =>
      http()
        .get('/v1/probe/cached-read')
        .set('x-mm-bff-key', STOREFRONT_KEY)
        .set('x-mm-client-ip', '203.0.113.7');
    for (let i = 0; i < 300; i++) await shopper().expect(200);
    await shopper().expect(429);
  }, 60_000);

  it('maps domain errors and hides internal error details', async () => {
    const conflict = await http().get('/v1/probe/conflict').expect(409);
    expect(conflict.body).toMatchObject({ code: 'OUT_OF_STOCK', detail: 'Only 2 left.' });

    const boom = await http().get('/v1/probe/boom').expect(500);
    expect(boom.body.code).toBe('INTERNAL');
    expect(JSON.stringify(boom.body)).not.toContain('hunter2');
  });
});
