import { defineConfig } from 'drizzle-kit';

/**
 * Migrations are generated SQL files committed to the repo and reviewed like code (PLAN §8.6).
 * Hand-written SQL (extensions, roles, RLS, append-only triggers) uses `drizzle-kit generate --custom`.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema/index.ts',
  out: './src/database/migrations',
  dbCredentials: {
    url:
      process.env.MIGRATION_DATABASE_URL ??
      'postgres://postgres:postgres@localhost:54329/mama_and_mini',
  },
  strict: true,
  verbose: true,
});
