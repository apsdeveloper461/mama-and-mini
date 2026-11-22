import type { AdminRole, Permission } from '@mm/contracts';

export interface CustomerPrincipal {
  kind: 'customer';
  customerId: string;
  sessionId: string;
}

export interface AdminPrincipal {
  kind: 'admin';
  adminId: string;
  /** Display name, for audit entries and timelines. */
  name: string;
  sessionId: string;
  role: AdminRole;
  /** Loaded from the database on every request — never taken from token claims. */
  permissions: readonly Permission[];
}

export type Principal = CustomerPrincipal | AdminPrincipal;

/**
 * Verifies bearer tokens and resolves principals (implemented by the auth module).
 * A route whose principal cannot be resolved is refused (fail closed).
 */
export interface AccessTokenVerifier {
  verifyCustomer(token: string | undefined): Promise<CustomerPrincipal>;
  verifyAdmin(token: string | undefined): Promise<AdminPrincipal>;
}

export const ACCESS_TOKEN_VERIFIER = Symbol('ACCESS_TOKEN_VERIFIER');
