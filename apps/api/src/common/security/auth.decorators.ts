import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController, ApiSecurity } from '@nestjs/swagger';
import type { Permission } from '@mm/contracts';

export const AUTH_KIND_KEY = 'mm:auth-kind';
export const PERMISSIONS_KEY = 'mm:permissions';
export const SECRET_NAME_KEY = 'mm:secret-name';

export type AuthKind = 'public' | 'customer' | 'admin' | 'secret';
export type SecretName = 'jobs';

/** Explicitly open route. Every use is listed in test/security/public-routes.snapshot.json. */
export const Public = () => SetMetadata(AUTH_KIND_KEY, 'public' satisfies AuthKind);

/** Requires a signed-in customer (storefront BFF only). */
export const CustomerAuth = () =>
  applyDecorators(
    SetMetadata(AUTH_KIND_KEY, 'customer' satisfies AuthKind),
    ApiBearerAuth('customer'),
    ApiSecurity('bff-key'),
  );

/**
 * Requires a signed-in admin holding ALL listed permissions. Use `'any-admin'` only for
 * self-service routes (own profile, own sessions). An admin route without this decorator is denied.
 */
export const AdminAuth = (permissions: readonly [Permission, ...Permission[]] | 'any-admin') =>
  applyDecorators(
    SetMetadata(AUTH_KIND_KEY, 'admin' satisfies AuthKind),
    SetMetadata(PERMISSIONS_KEY, permissions),
    ApiBearerAuth('admin'),
    ApiSecurity('bff-key'),
  );

/** Machine-to-machine route authenticated by a shared secret header (e.g. the jobs tick). */
export const SecretAuth = (name: SecretName) =>
  applyDecorators(
    SetMetadata(AUTH_KIND_KEY, 'secret' satisfies AuthKind),
    SetMetadata(SECRET_NAME_KEY, name),
    ApiExcludeController(),
  );
