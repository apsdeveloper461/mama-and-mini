import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { AppConfig } from '../config/app-config';
import * as schema from './schema';

export type Database = PostgresJsDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Repository methods accept either so they compose inside a caller's transaction. */
export type DbOrTx = Database | Transaction;
export type SqlClient = postgres.Sql;

export const DATABASE = Symbol('DATABASE');
export const SQL_CLIENT = Symbol('SQL_CLIENT');

/**
 * Serverless-friendly connection: the database's connection pooler, no prepared statements,
 * a tiny pool per function instance (PLAN §7.1 "Database connectivity").
 */
export function createSqlClient(url: string, max: number): SqlClient {
  return postgres(url, {
    prepare: false,
    max,
    idle_timeout: 20,
    connect_timeout: 10,
    connection: { application_name: 'mm-api' },
    onnotice: () => undefined,
  });
}

export function createDatabase(sql: SqlClient): Database {
  return drizzle(sql, { schema });
}

class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(SQL_CLIENT) private readonly sql: SqlClient) {}

  async onApplicationShutdown(): Promise<void> {
    await this.sql.end({ timeout: 5 });
  }
}

@Global()
@Module({
  providers: [
    {
      provide: SQL_CLIENT,
      inject: [AppConfig],
      useFactory: (config: AppConfig) =>
        createSqlClient(config.env.DATABASE_URL, config.env.DATABASE_POOL_MAX),
    },
    { provide: DATABASE, inject: [SQL_CLIENT], useFactory: createDatabase },
    DatabaseLifecycle,
  ],
  exports: [DATABASE, SQL_CLIENT],
})
export class DatabaseModule {}
