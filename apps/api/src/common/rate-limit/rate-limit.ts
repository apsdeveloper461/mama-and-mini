import {
  CanActivate,
  ExecutionContext,
  Global,
  Inject,
  Injectable,
  Module,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../errors/app-error';
import { AppRequest } from '../http/app-request';
import { SQL_CLIENT, type SqlClient } from '../../database/database.module';
import { RATE_LIMITER, RateLimiter, RateLimitRule } from './rate-limiter';

export const RATE_LIMIT_KEY = 'mm:rate-limit';
const SKIP_RATE_LIMIT_KEY = 'mm:skip-rate-limit';

export interface RateLimitOptions extends RateLimitRule {
  /** Builds the bucket key; defaults to the client IP. Return null to skip this rule. */
  key?: (req: AppRequest) => string | null;
}

/** Route-specific limit (applied in addition to the global per-IP default). */
export const RateLimit = (...rules: RateLimitOptions[]) => SetMetadata(RATE_LIMIT_KEY, rules);

/** Exempts a route or controller from limits that require the database. */
export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT_KEY, true);

export const DEFAULT_PUBLIC_RULE: RateLimitRule = {
  name: 'default',
  limit: 300,
  windowSeconds: 60,
};

/**
 * Cacheable reads a Next.js server makes for every shopper at once (menus, listings) all come from
 * that server's address, so they share one generous bucket per BFF instead of the per-IP default.
 * Anything shopper-specific is sent with the shopper's IP and keeps the per-IP limits.
 */
export const BFF_SERVER_RULE: RateLimitRule = {
  name: 'bff-server',
  limit: 6000,
  windowSeconds: 60,
};

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    if (
      this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      return true;
    }
    const req = context.switchToHttp().getRequest<AppRequest>();
    const rules =
      this.reflector.getAllAndOverride<RateLimitOptions[] | undefined>(RATE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const base: RateLimitOptions = req.serverCall
      ? { ...BFF_SERVER_RULE, key: () => `bff:${req.bffClient}` }
      : DEFAULT_PUBLIC_RULE;
    const all: RateLimitOptions[] = [base, ...rules];
    for (const rule of all) {
      const key = rule.key ? rule.key(req) : req.clientIp;
      if (key === null) continue;
      const result = await this.limiter.consume(rule, key);
      if (!result.allowed) throw AppError.rateLimited(result.retryAfterSeconds);
    }
    return true;
  }
}

@Global()
@Module({
  providers: [
    {
      provide: RATE_LIMITER,
      inject: [SQL_CLIENT],
      // Counters live in Postgres, shared by every server instance: no extra service to run.
      useFactory: (sql: SqlClient): RateLimiter => new RateLimiter(sql),
    },
  ],
  exports: [RATE_LIMITER],
})
export class RateLimitModule {}
