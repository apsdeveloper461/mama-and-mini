import { Controller, Global, HttpCode, Module, Post } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { SecretAuth } from '../../common/security/auth.decorators';
import { DATABASE, type Database } from '../../database/database.module';
import { JobRunner, type RunSummary } from './job-runner';

/** Leaves headroom under the function's maxDuration (60s in vercel.json). */
const TICK_BUDGET_MS = 40_000;

@Controller('internal/jobs')
export class JobsController {
  constructor(private readonly runner: JobRunner) {}

  /** Called every minute by Supabase pg_cron + pg_net with the x-mm-secret header. */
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

@Global()
@Module({
  controllers: [JobsController],
  providers: [
    { provide: JobRunner, inject: [DATABASE], useFactory: (db: Database) => new JobRunner(db) },
  ],
  exports: [JobRunner],
})
export class JobsModule {}
