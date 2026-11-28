import { createHash } from 'node:crypto';
import type { SqlClient } from '../../database/database.module';

export interface RateLimitRule {
  /** Bucket name, e.g. "admin-login". */
  name: string;
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export const RATE_LIMITER = Symbol('RATE_LIMITER');

/** How often (per call) expired counters are swept, so the table never grows without bound. */
const SWEEP_CHANCE = 0.01;

/**
 * Rate limits kept in Postgres (table `rate_limits`), shared by every server instance, so no extra
 * service is needed. Fixed windows: each key has a count and the moment its window ends; one
 * atomic upsert either adds one or starts a new window. Keys are hashed, so no IP address or email
 * is stored. The table is unlogged: fast, and losing counters on a database restart is harmless.
 */
export class RateLimiter {
  /** Mixed into every key; reset() moves to fresh buckets without touching the database. */
  private generation = 0;

  constructor(private readonly sql: SqlClient) {}

  async consume(rule: RateLimitRule, key: string): Promise<RateLimitResult> {
    const id = createHash('sha256')
      .update(`${this.generation}:${rule.name}:${key}`)
      .digest('base64url');
    const [row] = await this.sql<{ count: number; retry_after: number }[]>`
      INSERT INTO rate_limits (key, count, reset_at)
      VALUES (${id}, 1, now() + make_interval(secs => ${rule.windowSeconds}))
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.count + 1 END,
        reset_at = CASE WHEN rate_limits.reset_at <= now() THEN EXCLUDED.reset_at
                        ELSE rate_limits.reset_at END
      RETURNING count, ceil(extract(epoch FROM reset_at - now()))::int AS retry_after`;
    if (Math.random() < SWEEP_CHANCE) {
      void this.sql`DELETE FROM rate_limits WHERE reset_at < now() - interval '1 hour'`.catch(
        () => undefined,
      );
    }
    return {
      allowed: row!.count <= rule.limit,
      retryAfterSeconds: Math.max(1, row!.retry_after),
    };
  }

  /** Tests only: start every bucket afresh (old rows expire and are swept as usual). */
  reset(): void {
    this.generation += 1;
  }
}
