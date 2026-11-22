import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RouteInventory, RouteInfo } from '../../src/common/security/route-inventory';
import { createTestApp } from '../helpers/test-app';

/**
 * "No unprotected admin route" gate (docs/PLAN.md §9.3 item 5). Fails CI when:
 *  - any route has no auth decorator,
 *  - any admin route lacks a permission requirement,
 *  - any /v1/admin route is customer-authenticated,
 *  - the set of public routes changes without updating the reviewed snapshot.
 */
describe('route inventory (security gate)', () => {
  let app: NestExpressApplication;
  let routes: RouteInfo[];

  beforeAll(async () => {
    app = await createTestApp();
    routes = app.get(RouteInventory).list();
  });

  afterAll(async () => {
    await app.close();
  });

  it('finds routes', () => {
    expect(routes.length).toBeGreaterThan(0);
  });

  it('every route declares how it is authenticated', () => {
    const missing = routes.filter((route) => route.auth === null);
    expect(missing, 'routes without @Public/@CustomerAuth/@AdminAuth/@SecretAuth').toEqual([]);
  });

  it('every admin-authenticated route declares permissions', () => {
    const missing = routes.filter((route) => route.auth === 'admin' && !route.permissions);
    expect(missing).toEqual([]);
  });

  it('admin paths are never customer-authenticated', () => {
    const wrong = routes.filter(
      (route) => route.path.startsWith('/v1/admin') && route.auth === 'customer',
    );
    expect(wrong).toEqual([]);
  });

  it('secret routes live under /v1/internal', () => {
    const wrong = routes.filter(
      (route) => route.auth === 'secret' && !route.path.startsWith('/v1/internal'),
    );
    expect(wrong).toEqual([]);
  });

  it('public routes match the reviewed snapshot', () => {
    const snapshotPath = resolve(__dirname, 'public-routes.snapshot.json');
    const expected = JSON.parse(readFileSync(snapshotPath, 'utf8')) as Array<{
      method: string;
      path: string;
    }>;
    const actual = routes
      .filter((route) => route.auth === 'public')
      .map(({ method, path }) => ({ method, path }));
    expect(actual, 'Update test/security/public-routes.snapshot.json after review').toEqual(
      expected,
    );
  });
});
