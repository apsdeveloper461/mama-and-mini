import { Logger } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Database, DbOrTx } from '../../database/database.module';
import { jobs } from '../../database/schema';

export type JobHandler = (
  payload: Record<string, unknown>,
  context: { jobId: string; attempt: number },
) => Promise<void>;

/** Throw from a handler when retrying cannot help (e.g. the email address is invalid). */
export class PermanentJobError extends Error {}

export interface EnqueueInput {
  type: string;
  payload?: Record<string, unknown>;
  runAt?: Date;
  /** Same key → same job (ON CONFLICT DO NOTHING). */
  idempotencyKey?: string;
  maxAttempts?: number;
}

export interface RunSummary {
  processed: number;
  succeeded: number;
  retried: number;
  failed: number;
}

/** Backoff after attempt n (1-based): 1 min, 5 min, 30 min, 2 h, 6 h (PLAN §11). */
export function backoffSeconds(attempt: number): number {
  const schedule = [60, 300, 1_800, 7_200, 21_600];
  return schedule[Math.min(attempt, schedule.length) - 1] ?? 21_600;
}

type ClaimedJob = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
};

/**
 * Transactional outbox runner (PLAN D7). Jobs are claimed with FOR UPDATE SKIP LOCKED, so concurrent
 * ticks and after-response runs never execute the same job twice; a stuck "running" job is reclaimed
 * once its lock expires.
 */
export class JobRunner {
  private readonly handlers = new Map<string, JobHandler>();
  private readonly logger = new Logger('Jobs');

  constructor(private readonly db: Database) {}

  register(type: string, handler: JobHandler): void {
    if (this.handlers.has(type)) throw new Error(`Job handler "${type}" registered twice`);
    this.handlers.set(type, handler);
  }

  /** Call inside the business transaction so the job commits (or rolls back) with the change. */
  async enqueue(db: DbOrTx, input: EnqueueInput): Promise<string | null> {
    const [row] = await db
      .insert(jobs)
      .values({
        type: input.type,
        payload: input.payload ?? {},
        runAt: input.runAt ?? new Date(),
        idempotencyKey: input.idempotencyKey,
        maxAttempts: input.maxAttempts ?? 6,
      })
      .onConflictDoNothing({ target: jobs.idempotencyKey })
      .returning({ id: jobs.id });
    return row?.id ?? null;
  }

  /** Processes due jobs until none remain or the time budget is spent. */
  async runDue(options: { budgetMs: number; batchSize?: number }): Promise<RunSummary> {
    const summary: RunSummary = { processed: 0, succeeded: 0, retried: 0, failed: 0 };
    const deadline = Date.now() + options.budgetMs;
    while (Date.now() < deadline) {
      const claimed = await this.claim(options.batchSize ?? 10);
      if (claimed.length === 0) break;
      for (const job of claimed) await this.execute(job, summary);
    }
    return summary;
  }

  /** Runs specific jobs right away (used after a request commits); anything left is picked up by the tick. */
  async runNow(ids: string[]): Promise<RunSummary> {
    const summary: RunSummary = { processed: 0, succeeded: 0, retried: 0, failed: 0 };
    if (ids.length === 0) return summary;
    const claimed = await this.claim(ids.length, ids);
    for (const job of claimed) await this.execute(job, summary);
    return summary;
  }

  private async claim(limit: number, ids?: string[]): Promise<ClaimedJob[]> {
    // Drizzle expands an array value into a bound parameter list: IN ($1, $2, …).
    const onlyIds = ids ? sql`AND id IN ${ids}` : sql``;
    const rows = await this.db.execute<ClaimedJob>(sql`
      UPDATE jobs
         SET status = 'running',
             locked_until = now() + interval '5 minutes',
             attempts = attempts + 1,
             updated_at = now()
       WHERE id IN (
         SELECT id FROM jobs
          WHERE ((status = 'queued' AND run_at <= now())
             OR (status = 'running' AND locked_until < now()))
            ${onlyIds}
          ORDER BY run_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
       )
      RETURNING id, type, payload, attempts, max_attempts`);
    return [...rows];
  }

  private async execute(job: ClaimedJob, summary: RunSummary): Promise<void> {
    summary.processed += 1;
    const handler = this.handlers.get(job.type);
    try {
      if (!handler) throw new PermanentJobError(`No handler registered for job type "${job.type}"`);
      await handler(job.payload, { jobId: job.id, attempt: job.attempts });
      await this.db.execute(sql`
        UPDATE jobs SET status = 'succeeded', locked_until = NULL, last_error = NULL, updated_at = now()
         WHERE id = ${job.id}`);
      summary.succeeded += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const permanent = error instanceof PermanentJobError || job.attempts >= job.max_attempts;
      if (permanent) {
        await this.db.execute(sql`
          UPDATE jobs SET status = 'failed', locked_until = NULL, last_error = ${message}, updated_at = now()
           WHERE id = ${job.id}`);
        summary.failed += 1;
        this.logger.error(
          { jobId: job.id, type: job.type, attempt: job.attempts },
          `Job failed permanently: ${message}`,
        );
      } else {
        const delay = backoffSeconds(job.attempts);
        await this.db.execute(sql`
          UPDATE jobs SET status = 'queued', locked_until = NULL, last_error = ${message},
                 run_at = now() + make_interval(secs => ${delay}), updated_at = now()
           WHERE id = ${job.id}`);
        summary.retried += 1;
        this.logger.warn(
          { jobId: job.id, type: job.type, attempt: job.attempts },
          `Job will retry in ${delay}s: ${message}`,
        );
      }
    }
  }
}
