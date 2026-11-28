import { Controller, Global, HttpCode, Inject, Module, Post } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { SecretAuth } from '../../common/security/auth.decorators';
import { sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { maintenanceRuns } from '../../database/schema';
import { JobRunner, type RunSummary } from './job-runner';

/** Leaves headroom under the function's maxDuration (60s in vercel.json). */
const TICK_BUDGET_MS = 40_000;

@Controller('internal/jobs')
export class JobsController {
  constructor(private readonly runner: JobRunner) {}

  /**
   * Runs due jobs (retries and delayed emails). Called on a schedule with the x-mm-secret header:
   * by pg_cron + pg_net on Supabase, or by Upstash QStash (docs/runbooks/scheduler.md).
   */
  @Post('tick')
  @HttpCode(200)
  @SecretAuth('jobs')
  @RateLimit({ name: 'jobs-tick', limit: 10, windowSeconds: 60 })
  tick(): Promise<RunSummary> {
    return this.runner.runDue({ budgetMs: TICK_BUDGET_MS });
  }
}

/**
 * Runs freshly committed jobs after the response is sent (Vercel keeps the function alive via
 * waitUntil). Failures are harmless: the job stays queued for the next tick.
 */
export function runAfterResponse(runner: JobRunner, jobIds: Array<string | null>): void {
  const ids = jobIds.filter((id): id is string => id !== null);
  if (ids.length === 0) return;
  waitUntil(runner.runNow(ids).catch(() => undefined));
}

/** The daily retention cleanup (migration 0003), for schedulers outside the database. */
@Controller('internal/maintenance')
export class MaintenanceController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Post('run')
  @HttpCode(200)
  @SecretAuth('jobs')
  @RateLimit({ name: 'maintenance-run', limit: 5, windowSeconds: 3600 })
  run(): Promise<{ tasks: Array<{ task: string; rowsAffected: number }> }> {
    // One transaction, so now() is the same for the cleanup and for reading what it recorded.
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT mm_run_maintenance()`);
      const tasks = await tx
        .select({ task: maintenanceRuns.task, rowsAffected: maintenanceRuns.rowsAffected })
        .from(maintenanceRuns)
        .where(sql`${maintenanceRuns.createdAt} = now()`)
        .orderBy(maintenanceRuns.task);
      return { tasks };
    });
  }
}

@Global()
@Module({
  controllers: [JobsController, MaintenanceController],
  providers: [
    { provide: JobRunner, inject: [DATABASE], useFactory: (db: Database) => new JobRunner(db) },
  ],
  exports: [JobRunner],
})
export class JobsModule {}
