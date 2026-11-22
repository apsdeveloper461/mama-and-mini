import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  createDatabase,
  createSqlClient,
  type Database,
  type SqlClient,
} from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import {
  categories,
  cities,
  countries,
  orders,
  products,
  productVariants,
  shippingRates,
  storeSettings,
} from '../../src/database/schema';
import {
  CATEGORY_TREE,
  CITIES,
  COLLECTIONS,
  REGIONS,
} from '../../src/database/seeds/reference-data';
import { seedReference } from '../../src/database/seeds/seed-reference';
import { JobRunner } from '../../src/modules/jobs/job-runner';
import { createTempDatabase } from '../helpers/temp-database';

const available = inject('databaseAvailable');

const APPEND_ONLY = ['order_events', 'inventory_movements', 'audit_logs'];

/** Drizzle wraps driver errors; the Postgres constraint name is on the cause. */
async function expectConstraint(promise: Promise<unknown>, constraint: string): Promise<void> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e as { cause?: { constraint_name?: string } },
  );
  expect(error, `expected ${constraint} to reject the write`).not.toBeNull();
  expect(error?.cause?.constraint_name).toBe(constraint);
}

function countTree(nodes: typeof CATEGORY_TREE): number {
  return nodes.reduce((total, node) => total + 1 + countTree(node.children ?? []), 0);
}

describe.runIf(available)('database (migrations, security, seeds, jobs)', () => {
  let drop: () => Promise<void>;
  let client: SqlClient;
  let db: Database;

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    client = createSqlClient(temp.url, 5);
    db = createDatabase(client);
  }, 60_000);

  afterAll(async () => {
    await client?.end({ timeout: 5 });
    await drop?.();
  });

  describe('security baseline (PLAN §8.4–8.5)', () => {
    it('enables row level security with the mm_app policy on every table', async () => {
      const rows = await client<{ tablename: string; rowsecurity: boolean; policies: number }[]>`
        SELECT t.tablename, t.rowsecurity,
               (SELECT count(*)::int FROM pg_policies p
                 WHERE p.schemaname = 'public' AND p.tablename = t.tablename AND p.policyname = 'mm_app_access') AS policies
          FROM pg_tables t WHERE t.schemaname = 'public'`;
      expect(rows.length).toBeGreaterThan(35);
      const insecure = rows
        .filter((row) => !row.rowsecurity || row.policies !== 1)
        .map((r) => r.tablename);
      expect(insecure).toEqual([]);
    });

    it('lets mm_app insert into append-only tables but never update or delete them', async () => {
      for (const table of APPEND_ONLY) {
        const privileges = await client<{ update: boolean; delete: boolean; insert: boolean }[]>`
          SELECT has_table_privilege('mm_app', ${`public.${table}`}, 'UPDATE') AS update,
                 has_table_privilege('mm_app', ${`public.${table}`}, 'DELETE') AS delete,
                 has_table_privilege('mm_app', ${`public.${table}`}, 'INSERT') AS insert`;
        expect(privileges[0], table).toEqual({ update: false, delete: false, insert: true });
      }
    });

    it('blocks edits to the audit trail even for the table owner', async () => {
      await client`INSERT INTO audit_logs (id, actor_type, actor_display, action)
                   VALUES (gen_random_uuid(), 'system', 'test', 'test.event')`;
      await expect(client`UPDATE audit_logs SET action = 'tampered'`).rejects.toThrow(
        /append-only/,
      );
      await expect(client`DELETE FROM audit_logs`).rejects.toThrow(/append-only/);
      await expect(client`TRUNCATE audit_logs`).rejects.toThrow(/append-only/);
    });

    it('denies mm_app from altering append-only rows', async () => {
      await expect(
        client.begin(async (tx) => {
          await tx`SET LOCAL ROLE mm_app`;
          await tx`UPDATE audit_logs SET action = 'tampered'`;
        }),
      ).rejects.toThrow(/permission denied/);
    });
  });

  describe('reference seed', () => {
    it('seeds Pakistan-only reference data idempotently', async () => {
      const first = await seedReference(db);
      const second = await seedReference(db);
      expect(second).toEqual(first);
      expect(first).toMatchObject({
        regions: REGIONS.length,
        cities: CITIES.length,
        categories: countTree(CATEGORY_TREE),
        collections: COLLECTIONS.length,
      });

      const enabled = await db.select().from(countries).where(eq(countries.isEnabled, true));
      expect(enabled.map((c) => c.code)).toEqual(['PK']);

      const activeRates = await db
        .select()
        .from(shippingRates)
        .where(eq(shippingRates.isActive, true));
      expect(activeRates, 'rates stay off until the owner sets real prices').toEqual([]);

      const unzoned = await db
        .select()
        .from(cities)
        .where(sql`${cities.zoneId} IS NULL`);
      expect(unzoned).toEqual([]);
    });

    it('builds the category paths from the brand guide', async () => {
      const [toys] = await db
        .select()
        .from(categories)
        .where(eq(categories.path, 'mini-world/toys-and-games'));
      expect(toys).toMatchObject({ depth: 2, audience: 'mini', name: 'Toys & Games' });
      const [eid] = await db
        .select()
        .from(categories)
        .where(eq(categories.path, 'gifts-and-occasions/eid-and-ramadan-islamic-essentials'));
      expect(eid?.depth).toBe(2);
    });

    it('starts with every trust claim switched off', async () => {
      const [claims] = await db
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.key, 'trust.claims'));
      expect(
        Object.values(claims!.value as Record<string, boolean>).every((v) => v === false),
      ).toBe(true);
    });
  });

  describe('integrity constraints', () => {
    let variantInsert: (values: Partial<typeof productVariants.$inferInsert>) => Promise<unknown>;

    beforeAll(async () => {
      const [product] = await db
        .insert(products)
        .values({ title: 'Silicone Teether', slug: 'silicone-teether' })
        .returning();
      variantInsert = (values) =>
        db.insert(productVariants).values({
          productId: product!.id,
          sku: `SKU-${Math.random()}`,
          priceMinor: 120_000,
          ...values,
        });
    });

    it('rejects negative stock and sale prices that are not below the actual price', async () => {
      await expectConstraint(variantInsert({ stockOnHand: -1 }), 'variants_stock_chk');
      await expectConstraint(variantInsert({ salePriceMinor: 150_000 }), 'variants_sale_price_chk');
      await expect(
        variantInsert({ salePriceMinor: 99_900, stockOnHand: 5 }),
      ).resolves.toBeDefined();
    });

    it('numbers orders and enforces COD-only, consistent totals', async () => {
      const base = {
        email: 'ayesha@example.com',
        phoneE164: '+923001234567',
        customerName: 'Ayesha',
        subtotalMinor: 300_000,
        shippingMinor: 20_000,
        totalMinor: 320_000,
        shippingAddress: {
          fullName: 'Ayesha',
          phoneE164: '+923001234567',
          countryCode: 'PK',
          region: 'Punjab',
          city: 'Lahore',
          area: 'Model Town',
          line1: 'House 1',
          landmark: null,
          postalCode: null,
        },
        zoneSnapshot: { name: 'Major cities' },
      };
      const [order] = await db.insert(orders).values(base).returning();
      expect(order?.orderNumber).toMatch(/^MM-1\d{4}$/);
      expect(order?.status).toBe('pending_confirmation');
      expect(order?.searchText).toContain('ayesha');

      await expectConstraint(
        db.insert(orders).values({ ...base, totalMinor: 1 }),
        'orders_total_chk',
      );
      await expectConstraint(
        db.insert(orders).values({ ...base, paymentMethod: 'card' }),
        'orders_cod_only_chk',
      );
    });
  });

  describe('retention maintenance', () => {
    it('removes expired carts and records each task run', async () => {
      await client`INSERT INTO carts (id, token_hash, expires_at)
                   VALUES (gen_random_uuid(), 'expired-cart', now() - interval '1 day'),
                          (gen_random_uuid(), 'live-cart', now() + interval '1 day')`;
      await client`SELECT mm_run_maintenance()`;
      const carts = await client<{ token_hash: string }[]>`SELECT token_hash FROM carts`;
      expect(carts.map((c) => c.token_hash)).toEqual(['live-cart']);
      const runs = await client<{ task: string; rows_affected: number }[]>`
        SELECT task, rows_affected FROM maintenance_runs WHERE task = 'carts'`;
      expect(runs).toEqual([{ task: 'carts', rows_affected: 1 }]);
    });
  });

  describe('jobs outbox', () => {
    it('runs due jobs once, retries failures with backoff and survives concurrent runners', async () => {
      const runner = new JobRunner(db);
      const seen: string[] = [];
      runner.register('test.ok', async (payload) => {
        seen.push(String(payload.n));
      });
      runner.register('test.flaky', async () => {
        throw new Error('temporary outage');
      });

      for (let n = 0; n < 8; n++) await runner.enqueue(db, { type: 'test.ok', payload: { n } });
      const duplicate = await runner.enqueue(db, {
        type: 'test.ok',
        payload: { n: 99 },
        idempotencyKey: 'once',
      });
      const again = await runner.enqueue(db, {
        type: 'test.ok',
        payload: { n: 99 },
        idempotencyKey: 'once',
      });
      expect(duplicate).not.toBeNull();
      expect(again).toBeNull();
      const flakyId = await runner.enqueue(db, { type: 'test.flaky' });

      const [a, b] = await Promise.all([
        runner.runDue({ budgetMs: 5_000, batchSize: 2 }),
        runner.runDue({ budgetMs: 5_000, batchSize: 2 }),
      ]);
      expect(seen.sort()).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '99'].sort());
      expect(a.succeeded + b.succeeded).toBe(9);
      expect(a.retried + b.retried).toBe(1);

      const [flaky] = await client<
        { status: string; attempts: number; delay: number; last_error: string }[]
      >`
        SELECT status, attempts, last_error, extract(epoch FROM run_at - now())::int AS delay
          FROM jobs WHERE id = ${flakyId!}`;
      expect(flaky).toMatchObject({
        status: 'queued',
        attempts: 1,
        last_error: 'temporary outage',
      });
      expect(flaky!.delay).toBeGreaterThan(50);
    });

    it('fails jobs without a handler permanently', async () => {
      const runner = new JobRunner(db);
      const id = await runner.enqueue(db, { type: 'test.unknown' });
      const summary = await runner.runNow([id!]);
      expect(summary).toMatchObject({ processed: 1, failed: 1 });
    });
  });
});
