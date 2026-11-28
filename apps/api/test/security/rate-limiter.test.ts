import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { RateLimiter } from '../../src/common/rate-limit/rate-limiter';
import { createSqlClient, type SqlClient } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { createTempDatabase } from '../helpers/temp-database';

const available = inject('databaseAvailable');

/** Rate limits kept in Postgres instead of Redis (docs/PLAN.md §10.5). */
describe.runIf(available)('rate limiter (Postgres)', () => {
  let sql: SqlClient;
  let drop: () => Promise<void>;
  let limiter: RateLimiter;

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    sql = createSqlClient(temp.url, 10);
    limiter = new RateLimiter(sql);
  }, 120_000);

  afterAll(async () => {
    await sql?.end();
    await drop?.();
  });

  it('allows up to the limit, then refuses with a retry time', async () => {
    const rule = { name: 'test-login', limit: 3, windowSeconds: 60 };
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await limiter.consume(rule, '203.0.113.7'));
    expect(results.map((result) => result.allowed)).toEqual([true, true, true, false, false]);
    expect(results[4]!.retryAfterSeconds).toBeGreaterThan(0);
    expect(results[4]!.retryAfterSeconds).toBeLessThanOrEqual(60);
    // Another key, or the same key under another rule, has its own count.
    expect((await limiter.consume(rule, '203.0.113.8')).allowed).toBe(true);
    expect((await limiter.consume({ ...rule, name: 'other' }, '203.0.113.7')).allowed).toBe(true);
  });

  it('never lets more through than the limit, however many arrive at once', async () => {
    const rule = { name: 'test-burst', limit: 10, windowSeconds: 60 };
    const results = await Promise.all(
      Array.from({ length: 40 }, () => limiter.consume(rule, 'burst-key')),
    );
    expect(results.filter((result) => result.allowed)).toHaveLength(10);
  });

  it('starts a new window once the old one ends', async () => {
    const rule = { name: 'test-window', limit: 1, windowSeconds: 1 };
    expect((await limiter.consume(rule, 'k')).allowed).toBe(true);
    expect((await limiter.consume(rule, 'k')).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect((await limiter.consume(rule, 'k')).allowed).toBe(true);
  });

  it('stores only hashes of keys, never the IP address or email itself', async () => {
    await limiter.consume(
      { name: 'test-privacy', limit: 5, windowSeconds: 60 },
      'mama@example.test',
    );
    const rows = await sql<{ key: string }[]>`SELECT key FROM rate_limits`;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((row) => /example|203\.0/.test(row.key))).toBe(false);
  });
});
