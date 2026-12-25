import { randomBytes } from 'node:crypto';
import postgres from 'postgres';

/** Server used for throwaway test databases: CI's Postgres service or `docker compose up -d` locally. */
export const ADMIN_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/mama_and_mini';

export async function isDatabaseAvailable(): Promise<boolean> {
  const sql = postgres(ADMIN_DATABASE_URL, {
    max: 1,
    connect_timeout: 3,
    onnotice: () => undefined,
  });
  try {
    await sql`select 1`;
    return true;
  } catch {
    return false;
  } finally {
    await sql.end({ timeout: 1 }).catch(() => undefined);
  }
}

/**
 * Creates the `mm_app` role the migrations need, once, before any test file runs. Roles belong to the
 * whole server, so on a fresh one (every CI run) test files migrating at the same moment would
 * otherwise all find it missing, and all but one fail to create it.
 */
export async function ensureAppRole(): Promise<void> {
  const admin = postgres(ADMIN_DATABASE_URL, { max: 1, onnotice: () => undefined });
  try {
    const existing = await admin`select 1 from pg_roles where rolname = 'mm_app'`;
    if (existing.length === 0) await admin`create role mm_app nologin`;
  } finally {
    await admin.end();
  }
}

/** Creates an empty database for one test file and returns its URL plus a cleanup function. */
export async function createTempDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const name = `mm_test_${randomBytes(5).toString('hex')}`;
  const admin = postgres(ADMIN_DATABASE_URL, { max: 1, onnotice: () => undefined });
  await admin.unsafe(`CREATE DATABASE ${name}`);
  await admin.end();

  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    drop: async () => {
      const cleanup = postgres(ADMIN_DATABASE_URL, { max: 1, onnotice: () => undefined });
      await cleanup.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await cleanup.end();
    },
  };
}
