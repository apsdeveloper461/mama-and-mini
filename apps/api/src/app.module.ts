import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE, DiscoveryModule } from '@nestjs/core';
import { ZodValidationPipe } from 'nestjs-zod';
import { ProblemDetailsFilter } from './common/errors/problem-details.filter';
import { RequestContextMiddleware } from './common/http/request-context.middleware';
import { LoggingModule } from './common/logging/logging.module';
import { RateLimitGuard, RateLimitModule } from './common/rate-limit/rate-limit';
import { AuthGuard } from './common/security/auth.guard';
import { DenyAllVerifier } from './common/security/deny-all.verifier';
import { ACCESS_TOKEN_VERIFIER } from './common/security/principal';
import { RouteInventory } from './common/security/route-inventory';
import { ConfigModule } from './config/app-config';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './modules/health/health.module';
import { JobsModule } from './modules/jobs/jobs.module';

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    DatabaseModule,
    RateLimitModule,
    DiscoveryModule,
    JobsModule,
    HealthModule,
  ],
  providers: [
    RouteInventory,
    { provide: ACCESS_TOKEN_VERIFIER, useClass: DenyAllVerifier },
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    // Order matters: throttle first (cheap), then authenticate/authorize.
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*path');
  }
}
