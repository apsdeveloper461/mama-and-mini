import { CanActivate, ExecutionContext, Inject, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@mm/contracts';
import { AppConfig } from '../../config/app-config';
import { AppError } from '../errors/app-error';
import { AppRequest } from '../http/app-request';
import { secureCompare } from '../http/secure-compare';
import {
  AUTH_KIND_KEY,
  AuthKind,
  PERMISSIONS_KEY,
  SECRET_NAME_KEY,
  SecretName,
} from './auth.decorators';
import { ACCESS_TOKEN_VERIFIER, AccessTokenVerifier } from './principal';

export const SECRET_HEADER = 'x-mm-secret';

/**
 * Global, default-deny authentication and authorization (docs/PLAN.md §9.3):
 * - `/v1/admin/**` always requires the admin BFF key, whatever the route's auth kind;
 * - routes without auth metadata are denied (and caught earlier by the route inventory test);
 * - admin routes require every declared permission, loaded server-side per request.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly config: AppConfig,
    @Inject(ACCESS_TOKEN_VERIFIER) private readonly verifier: AccessTokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return false;
    const req = context.switchToHttp().getRequest<AppRequest>();
    const targets = [context.getHandler(), context.getClass()];
    const kind = this.reflector.getAllAndOverride<AuthKind | undefined>(AUTH_KIND_KEY, targets);

    if (req.path.startsWith('/v1/admin') && req.bffClient !== 'admin') {
      throw AppError.unauthenticated();
    }

    switch (kind) {
      case 'public':
        return true;

      case 'secret': {
        const name = this.reflector.getAllAndOverride<SecretName>(SECRET_NAME_KEY, targets);
        const expected = this.secretFor(name);
        if (!expected || !secureCompare(headerValue(req, SECRET_HEADER), expected)) {
          throw AppError.unauthenticated();
        }
        return true;
      }

      case 'customer': {
        if (req.bffClient !== 'storefront') throw AppError.unauthenticated();
        req.principal = await this.verifier.verifyCustomer(bearerToken(req));
        return true;
      }

      case 'admin': {
        const required = this.reflector.getAllAndOverride<
          readonly Permission[] | 'any-admin' | undefined
        >(PERMISSIONS_KEY, targets);
        if (!required) throw AppError.forbidden();
        const principal = await this.verifier.verifyAdmin(bearerToken(req));
        if (required !== 'any-admin' && !required.every((p) => principal.permissions.includes(p))) {
          throw AppError.forbidden();
        }
        req.principal = principal;
        return true;
      }

      default:
        this.logger.error(`Route ${req.method} ${req.path} has no auth decorator — denied.`);
        throw AppError.unauthenticated();
    }
  }

  private secretFor(name: SecretName | undefined): string | undefined {
    if (name === 'jobs') return this.config.env.JOBS_TICK_SECRET;
    return undefined;
  }
}

function headerValue(req: AppRequest, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function bearerToken(req: AppRequest): string | undefined {
  const value = headerValue(req, 'authorization');
  if (!value?.startsWith('Bearer ')) return undefined;
  const token = value.slice('Bearer '.length).trim();
  return token.length > 0 ? token : undefined;
}
