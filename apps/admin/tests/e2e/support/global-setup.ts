import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { E2E_DATABASE_URL, SERVER_DATABASE_URL, TEST_ADMINS } from './env';

/**
 * Creates a fresh database for the admin end-to-end run: migrations + reference data from the API's
 * build, plus the test-only admins. Uses the API package's own Postgres and argon2 libraries.
 */
export default async function globalSetup(): Promise<void> {
  const apiDir = resolve(import.meta.dirname, '../../../../api');
  const requireFromApi = createRequire(resolve(apiDir, 'package.json'));
  // Loaded from the API package (the admin app doesn't depend on them), typed minimally here.
  type Sql = ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>) & {
    unsafe(query: string): Promise<unknown>;
    end(): Promise<void>;
  };
  const postgres = requireFromApi('postgres') as (url: string, options: object) => Sql;
  const { hash } = requireFromApi('@node-rs/argon2') as {
    hash(password: string, options: object): Promise<string>;
  };

  const server = postgres(SERVER_DATABASE_URL, { max: 1, onnotice: () => undefined });
  await server.unsafe('DROP DATABASE IF EXISTS mm_admin_e2e WITH (FORCE)');
  await server.unsafe('CREATE DATABASE mm_admin_e2e');
  await server.end();

  execFileSync(process.execPath, [resolve(apiDir, 'dist/cli/migrate.js'), '--seed'], {
    env: { ...process.env, MIGRATION_DATABASE_URL: E2E_DATABASE_URL },
    stdio: 'inherit',
  });

  const db = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => undefined });
  for (const admin of Object.values(TEST_ADMINS)) {
    const passwordHash = await hash(admin.password, {
      algorithm: 2,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
    await db`
      INSERT INTO admin_users (id, email, name, role, status, password_hash)
      VALUES (gen_random_uuid(), ${admin.email}, ${admin.name}, ${admin.role}, 'active', ${passwordHash})`;
  }
  await db.end();
}
