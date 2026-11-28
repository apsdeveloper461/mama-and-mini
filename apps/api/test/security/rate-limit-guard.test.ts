import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { RateLimitGuard, SkipRateLimit } from '../../src/common/rate-limit/rate-limit';
import type { RateLimiter } from '../../src/common/rate-limit/rate-limiter';

class HealthProbeController {}
SkipRateLimit()(HealthProbeController);

describe('RateLimitGuard', () => {
  it('skips database-backed limits for health checks before migrations', async () => {
    const consume = vi.fn();
    const guard = new RateLimitGuard(new Reflector(), { consume } as unknown as RateLimiter);
    const context = {
      getType: () => 'http',
      getHandler: () => () => undefined,
      getClass: () => HealthProbeController,
      switchToHttp: () => ({ getRequest: () => ({}) }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(consume).not.toHaveBeenCalled();
  });
});
