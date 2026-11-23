import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { SQL_CLIENT, type SqlClient } from '../../src/database/database.module';
import { runMigrations } from '../../src/database/migrate';
import { createTempDatabase } from '../helpers/temp-database';
import { createTestApp } from '../helpers/test-app';

const available = inject('databaseAvailable');

/** For schedulers outside the database, e.g. Upstash QStash on Neon (docs/runbooks/scheduler.md). */
describe.runIf(available)('scheduled maintenance endpoint', () => {
  let app: NestExpressApplication;
  let sql: SqlClient;
  let drop: () => Promise<void>;
  let originalUrl: string | undefined;

  const run = () => request(app.getHttpServer()).post('/v1/internal/maintenance/run');

  beforeAll(async () => {
    const temp = await createTempDatabase();
    drop = temp.drop;
    await runMigrations(temp.url);
    originalUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = temp.url;
    app = await createTestApp();
    sql = app.get<SqlClient>(SQL_CLIENT);
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = originalUrl;
    await drop?.();
  });

  it('needs the scheduler secret', async () => {
    await run().expect(401);
    await run().set('x-mm-secret', 'not-the-secret-0123456789abcdef').expect(401);
  });

  it('removes expired rows and reports each task', async () => {
    await sql`INSERT INTO carts (id, token_hash, expires_at)
              VALUES (gen_random_uuid(), 'expired-cart', now() - interval '1 day'),
                     (gen_random_uuid(), 'live-cart', now() + interval '1 day')`;
    const response = await run().set('x-mm-secret', process.env.JOBS_TICK_SECRET!).expect(200);
    const tasks = response.body.tasks as Array<{ task: string; rowsAffected: number }>;
    expect(tasks.find((task) => task.task === 'carts')).toEqual({ task: 'carts', rowsAffected: 1 });
    expect(tasks).toHaveLength(8);
    const carts = await sql<{ token_hash: string }[]>`SELECT token_hash FROM carts`;
    expect(carts.map((cart) => cart.token_hash)).toEqual(['live-cart']);
  });

  it("works as the API's own database role", async () => {
    await sql.begin(async (tx) => {
      await tx`SET LOCAL ROLE mm_app`;
      await tx`SELECT mm_run_maintenance()`;
    });
  });
});
