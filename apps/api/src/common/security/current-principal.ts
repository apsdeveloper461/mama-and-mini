import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { AppError } from '../errors/app-error';
import type { AppRequest } from '../http/app-request';
import type { AdminPrincipal, CustomerPrincipal } from './principal';

/** The signed-in admin on an @AdminAuth route (the guard has already verified it). */
export const CurrentAdmin = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AdminPrincipal => {
    const principal = ctx.switchToHttp().getRequest<AppRequest>().principal;
    if (principal?.kind !== 'admin') throw AppError.unauthenticated();
    return principal;
  },
);

/** The signed-in customer on a @CustomerAuth route (the guard has already verified it). */
export const CurrentCustomer = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): CustomerPrincipal => {
    const principal = ctx.switchToHttp().getRequest<AppRequest>().principal;
    if (principal?.kind !== 'customer') throw AppError.unauthenticated();
    return principal;
  },
);
