import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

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

export interface RateLimiter {
  consume(rule: RateLimitRule, key: string): Promise<RateLimitResult>;
  ping(): Promise<boolean>;
}

export const RATE_LIMITER = Symbol('RATE_LIMITER');

/** Shared limiter for serverless instances (staging/production). Sliding window. */
export class UpstashRateLimiter implements RateLimiter {
  private readonly limiters = new Map<string, Ratelimit>();

  constructor(private readonly redis: Redis) {}

  async consume(rule: RateLimitRule, key: string): Promise<RateLimitResult> {
    const id = `${rule.name}:${rule.limit}:${rule.windowSeconds}`;
    let limiter = this.limiters.get(id);
    if (!limiter) {
      limiter = new Ratelimit({
        redis: this.redis,
        limiter: Ratelimit.slidingWindow(rule.limit, `${rule.windowSeconds} s`),
        prefix: `mm:rl:${rule.name}`,
        analytics: false,
      });
      this.limiters.set(id, limiter);
    }
    const result = await limiter.limit(key);
    return {
      allowed: result.success,
      retryAfterSeconds: Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)),
    };
  }

  async ping(): Promise<boolean> {
    return (await this.redis.ping()) === 'PONG';
  }
}

/** Single-process fixed-window limiter for local development and tests only. */
export class MemoryRateLimiter implements RateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  async consume(rule: RateLimitRule, key: string): Promise<RateLimitResult> {
    const now = Date.now();
    const id = `${rule.name}:${key}`;
    const bucket = this.buckets.get(id);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(id, { count: 1, resetAt: now + rule.windowSeconds * 1000 });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    bucket.count += 1;
    return {
      allowed: bucket.count <= rule.limit,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  async ping(): Promise<boolean> {
    return true;
  }

  reset(): void {
    this.buckets.clear();
  }
}
