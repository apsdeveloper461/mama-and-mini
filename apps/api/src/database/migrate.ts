import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

/** Source folder is used directly (it is committed and present on CI and Vercel builds). */
export const MIGRATIONS_FOLDER = resolve(__dirname, '../../src/database/migrations');

/** Applies pending migrations using a direct (non-pooled) connection with migrator privileges. */
export async function runMigrations(url: string): Promise<void> {
  const sql = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await sql.end({ timeout: 5 });
  }
}
