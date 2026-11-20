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
import { Redis } from '@upstash/redis';
import { AppConfig } from '../../config/app-config';
import { AppError } from '../errors/app-error';
import { AppRequest } from '../http/app-request';
import {
  MemoryRateLimiter,
  RATE_LIMITER,
  RateLimiter,
  RateLimitRule,
  UpstashRateLimiter,
} from './rate-limiter';

export const RATE_LIMIT_KEY = 'mm:rate-limit';

export interface RateLimitOptions extends RateLimitRule {
  /** Builds the bucket key; defaults to the client IP. Return null to skip this rule. */
  key?: (req: AppRequest) => string | null;
}

/** Route-specific limit (applied in addition to the global per-IP default). */
export const RateLimit = (...rules: RateLimitOptions[]) => SetMetadata(RATE_LIMIT_KEY, rules);

export const DEFAULT_PUBLIC_RULE: RateLimitRule = {
  name: 'default',
  limit: 300,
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
    const req = context.switchToHttp().getRequest<AppRequest>();
    const rules =
      this.reflector.getAllAndOverride<RateLimitOptions[] | undefined>(RATE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const all: RateLimitOptions[] = [DEFAULT_PUBLIC_RULE, ...rules];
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
      inject: [AppConfig],
      useFactory: (config: AppConfig): RateLimiter => {
        const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = config.env;
        if (url && token) return new UpstashRateLimiter(new Redis({ url, token }));
        return new MemoryRateLimiter();
      },
    },
  ],
  exports: [RATE_LIMITER],
})
export class RateLimitModule {}
