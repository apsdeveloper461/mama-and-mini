import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * End-to-end support shared by the storefront and admin Playwright suites: a production build of
 * the API on its own port, a throwaway database prepared from the API's migrations and fresh signing
 * keys per run. Nothing here is used by application code.
 */

/** apps/api, resolved from this package's build output (packages/test-utils/dist). */
export const API_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../../apps/api');

/** Loads a dependency the API owns (postgres, argon2) without the calling app depending on it. */
export function requireFromApi<T>(id: string): T {
  return createRequire(resolve(API_DIR, 'package.json'))(id) as T;
}

const serverUrl =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:54329/mama_and_mini';

/** URL of a database with this name on the test Postgres server. */
export function e2eDatabaseUrl(name: string): string {
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

type Sql = ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>) & {
  unsafe(query: string): Promise<unknown>;
  end(): Promise<void>;
};

/** A postgres.js client (the API's driver), typed minimally for test setup. */
export function connect(url: string): Sql {
  const postgres = requireFromApi<(url: string, options: object) => Sql>('postgres');
  return postgres(url, { max: 1, onnotice: () => undefined });
}

/** Drops and recreates the database, then applies the API's migrations and reference data. */
export async function prepareE2eDatabase(name: string): Promise<string> {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Unsafe database name: ${name}`);
  const server = connect(serverUrl);
  await server.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await server.unsafe(`CREATE DATABASE ${name}`);
  await server.end();

  const url = e2eDatabaseUrl(name);
  execFileSync(process.execPath, [resolve(API_DIR, 'dist/cli/migrate.js'), '--seed'], {
    env: { ...process.env, MIGRATION_DATABASE_URL: url },
    stdio: 'inherit',
  });
  return url;
}

/** argon2id with the API's parameters, for seeding test accounts. */
export async function hashPassword(password: string): Promise<string> {
  const { hash } = requireFromApi<{ hash(password: string, options: object): Promise<string> }>(
    '@node-rs/argon2',
  );
  return hash(password, { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
}

let keys: Record<string, string> | undefined;

/** Fresh Ed25519 key pairs (admin and customer) per test run; never committed. */
export function e2eSigningKeys(): Record<string, string> {
  if (keys) return keys;
  keys = {};
  for (const audience of ['ADMIN', 'CUSTOMER']) {
    const pair = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });
    keys[`JWT_${audience}_PRIVATE_KEY`] = pair.privateKey;
    keys[`JWT_${audience}_PUBLIC_KEY`] = pair.publicKey;
  }
  return keys;
}

export const E2E_BFF_KEYS = {
  storefront: 'e2e-storefront-bff-key-0123456789abcdef',
  admin: 'e2e-admin-bff-key-0123456789abcdef-xyz',
} as const;

/** Playwright `webServer` entry running the built API against an e2e database. */
export function apiWebServer(options: {
  port: number;
  databaseUrl: string;
  env?: Record<string, string>;
}) {
  return {
    // Started directly with node: `pnpm exec` doesn't forward the stop signal on Linux.
    command: `node ${resolve(API_DIR, 'dist/main.js')}`,
    url: `http://localhost:${options.port}/v1/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 5_000 },
    env: {
      APP_ENV: 'test',
      PORT: String(options.port),
      LOG_LEVEL: 'warn',
      DATABASE_URL: options.databaseUrl,
      BFF_KEY_ADMIN: E2E_BFF_KEYS.admin,
      BFF_KEY_STOREFRONT: E2E_BFF_KEYS.storefront,
      JOBS_TICK_SECRET: 'e2e-jobs-tick-secret-0123456789abcdef',
      OTP_HMAC_SECRET: 'e2e-otp-hmac-secret-0123456789abcdef-xyz',
      SWAGGER_ENABLED: 'false',
      // Product photos: kept on disk and served by this API, at the address the browser uses.
      STORAGE_DRIVER: 'local',
      API_PUBLIC_URL: `http://localhost:${options.port}`,
      LOCAL_STORAGE_DIR: resolve(tmpdir(), `mm-e2e-media-${options.port}`),
      ...e2eSigningKeys(),
      ...options.env,
    },
  };
}
