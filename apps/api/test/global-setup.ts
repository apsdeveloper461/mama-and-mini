import type { TestProject } from 'vitest/node';
import { ensureAppRole, isDatabaseAvailable } from './helpers/temp-database';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseAvailable: boolean;
  }
}

/** Checks once per run whether a Postgres server is reachable, and readies it for the database tests. */
export default async function setup(project: TestProject): Promise<void> {
  const available = await isDatabaseAvailable();
  if (process.env.CI && !available) {
    throw new Error('CI must provide a Postgres service (TEST_DATABASE_URL) for database tests');
  }
  if (available) await ensureAppRole();
  project.provide('databaseAvailable', available);
}
