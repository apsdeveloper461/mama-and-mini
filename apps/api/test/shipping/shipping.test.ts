import type { NestExpressApplication } from '@nestjs/platform-express';
import type {
  AdminShipping,
  AdminShippingZone,
  StoreCityList,
  StoreDeliveryEstimate,
} from '@mm/contracts';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { RATE_LIMITER } from '../../src/common/rate-limit/rate-limiter';
import type { MemoryRateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { DATABASE, type Database } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { auditLogs } from '../../src/database/schema';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { adminWithToken } from '../helpers/admin-session';
import { createTempDatabase } from '../helpers/temp-database';
import { ADMIN_KEY, createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

describe.runIf(available)('shipping settings (PLAN §6.2)', () => {
  let app: NestExpressApplication;
  let db: Database;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;
  let owner: string;
  let manager: string;
  let catalogManager: string;

  const admin = (
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    token = owner,
  ) =>
    request(app.getHttpServer())
      [method](path)
      .set('x-mm-bff-key', ADMIN_KEY)
      .set('authorization', `Bearer ${token}`);
  const store = (path: string) => request(app.getHttpServer()).get(path);
  const overview = async () =>
    (await admin('get', '/v1/admin/shipping').expect(200)).body as AdminShipping;
  const rate = (overrides: Record<string, unknown> = {}) => ({
    feeMinor: 200_00,
    freeOverMinor: 3_000_00,
    etaMinDays: 2,
    etaMaxDays: 4,
    isActive: true,
    ...overrides,
  });

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp();
    db = app.get<Database>(DATABASE);
    await seedReference(db);
    owner = (await adminWithToken(app, 'owner')).token;
    manager = (await adminWithToken(app, 'store_manager')).token;
    catalogManager = (await adminWithToken(app, 'catalog_manager')).token;
  }, 90_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  beforeEach(() => {
    (app.get(RATE_LIMITER) as MemoryRateLimiter).reset();
  });

  it('shows provinces, zones with their rates and cities to those who manage shipping', async () => {
    const shipping = await overview();
    expect(shipping.country).toEqual({ code: 'PK', name: 'Pakistan' });
    expect(shipping.regions.map((r) => r.name)).toContain('Punjab');
    const major = shipping.zones.find((zone) => zone.name === 'Major cities')!;
    expect(major.rate).toMatchObject({ feeMinor: 200_00, isActive: false });
    expect(major.cityCount).toBeGreaterThan(5);
    expect(shipping.cities.find((city) => city.name === 'Lahore')?.zoneId).toBe(major.id);

    await admin('get', '/v1/admin/shipping', manager).expect(200);
    await admin('get', '/v1/admin/shipping', catalogManager).expect(403);
  });

  it('switches delivery on for a zone, which the storefront estimate then reflects', async () => {
    const shipping = await overview();
    const major = shipping.zones.find((zone) => zone.name === 'Major cities')!;
    const lahore = shipping.cities.find((city) => city.name === 'Lahore')!;

    const updated = (
      await admin('put', `/v1/admin/shipping/zones/${major.id}`)
        .send({ name: 'Major cities', description: 'Fastest couriers', rate: rate() })
        .expect(200)
    ).body as AdminShippingZone;
    expect(updated).toMatchObject({ description: 'Fastest couriers', rate: rate() });

    const estimate = (await store(`/v1/store/shipping/estimate?city=${lahore.id}`).expect(200))
      .body as StoreDeliveryEstimate;
    expect(estimate).toMatchObject({ available: true, feeMinor: 200_00, freeOverMinor: 3_000_00 });

    const audited = await db.select({ action: auditLogs.action }).from(auditLogs);
    expect(audited.map((row) => row.action)).toContain('shipping.zone_update');
  });

  it('checks rates before saving them', async () => {
    const { zones } = await overview();
    const zone = zones[0]!;
    const late = await admin('put', `/v1/admin/shipping/zones/${zone.id}`)
      .send({ name: zone.name, description: '', rate: rate({ etaMinDays: 5, etaMaxDays: 2 }) })
      .expect(400);
    expect(late.body.errors[0].path).toBe('rate.etaMaxDays');
    await admin('put', `/v1/admin/shipping/zones/${zone.id}`)
      .send({ name: zone.name, description: '', rate: rate({ feeMinor: -1 }) })
      .expect(400);
    // Free delivery for a whole zone is allowed.
    await admin('put', `/v1/admin/shipping/zones/${zone.id}`)
      .send({ name: zone.name, description: '', rate: rate({ feeMinor: 0, freeOverMinor: null }) })
      .expect(200);
    const clash = await admin('post', '/v1/admin/shipping/zones')
      .send({ name: zone.name, rate: rate() })
      .expect(409);
    expect(clash.body.errors[0].path).toBe('name');
  });

  it('adds cities, moves them between zones and stops delivering to them', async () => {
    const shipping = await overview();
    const punjab = shipping.regions.find((region) => region.code === 'PB')!;
    const remote = (
      await admin('post', '/v1/admin/shipping/zones')
        .send({
          name: 'Remote areas',
          description: 'Hard-to-reach towns',
          rate: rate({ isActive: false }),
        })
        .expect(201)
    ).body as AdminShippingZone;

    const city = (
      await admin('post', '/v1/admin/shipping/cities')
        .send({ name: 'Murree', regionId: punjab.id, zoneId: remote.id })
        .expect(201)
    ).body as { id: string; zoneId: string };
    expect(city.zoneId).toBe(remote.id);
    const duplicate = await admin('post', '/v1/admin/shipping/cities')
      .send({ name: 'murree', regionId: punjab.id, zoneId: remote.id })
      .expect(409);
    expect(duplicate.body.errors[0].path).toBe('name');

    // Its zone's rate is off, so the estimate makes no promise yet.
    expect(
      (await store(`/v1/store/shipping/estimate?city=${city.id}`).expect(200)).body.available,
    ).toBe(false);

    // A zone with cities can't be deleted; an empty one can.
    await admin('delete', `/v1/admin/shipping/zones/${remote.id}`).expect(409);
    const major = shipping.zones.find((zone) => zone.name === 'Major cities')!;
    await admin('patch', `/v1/admin/shipping/cities/${city.id}`)
      .send({ zoneId: major.id })
      .expect(200);
    await admin('delete', `/v1/admin/shipping/zones/${remote.id}`).expect(204);

    await admin('patch', `/v1/admin/shipping/cities/${city.id}`)
      .send({ isActive: false })
      .expect(200);
    const { cities } = (await store('/v1/store/shipping/cities').expect(200)).body as StoreCityList;
    expect(cities.map((c) => c.name)).not.toContain('Murree');
    await store(`/v1/store/shipping/estimate?city=${city.id}`).expect(404);

    await admin('patch', `/v1/admin/shipping/cities/${city.id}`).send({}).expect(400);
    await admin('patch', `/v1/admin/shipping/cities/${city.id}`, catalogManager)
      .send({ isActive: true })
      .expect(403);
  });
});
