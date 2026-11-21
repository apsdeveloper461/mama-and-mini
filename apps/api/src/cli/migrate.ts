/* Applies pending migrations, then (with --seed) the idempotent reference seed. Used by deploy-api.yml. */
import { createDatabase, createSqlClient } from '../database/database.module';
import { runMigrations } from '../database/migrate';
import { seedReference } from '../database/seeds/seed-reference';

async function main(): Promise<void> {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error('MIGRATION_DATABASE_URL is required');

  await runMigrations(url);
  console.warn('Migrations applied.');

  if (process.argv.includes('--seed')) {
    const sql = createSqlClient(url, 1);
    try {
      const summary = await seedReference(createDatabase(sql));
      console.warn(`Reference data present: ${JSON.stringify(summary)}`);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
