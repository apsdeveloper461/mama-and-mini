import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AppError } from '../../common/errors/app-error';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { customerSessions, customers } from '../../database/schema';
import { SessionStore, type IssuedRefresh, type StoredSession } from './session-store';

/** Customer session lifetimes (docs/PLAN.md §10.3): 30 days sliding, 90 days at most. */
export const CUSTOMER_SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
export const CUSTOMER_SESSION_ABSOLUTE_MS = 90 * 24 * 60 * 60 * 1000;

export type CustomerRow = typeof customers.$inferSelect;

@Injectable()
export class CustomerSessionsService {
  private readonly store: SessionStore;

  constructor(@Inject(DATABASE) private readonly db: Database) {
    this.store = new SessionStore(db, customerSessions, 'customerId', {
      idleMs: CUSTOMER_SESSION_IDLE_MS,
      absoluteMs: CUSTOMER_SESSION_ABSOLUTE_MS,
    });
  }

  create(
    customerId: string,
    meta: { ip: string | null; userAgent: string | null },
    tx: DbOrTx = this.db,
  ): Promise<IssuedRefresh> {
    return this.store.create(customerId, meta, tx);
  }

  /** The session and customer behind an access token, only if both are still valid. */
  async loadActive(
    sessionId: string,
  ): Promise<{ sessionId: string; customer: CustomerRow } | null> {
    const [row] = await this.db
      .select({ sessionId: customerSessions.id, customer: customers })
      .from(customerSessions)
      .innerJoin(customers, eq(customers.id, customerSessions.customerId))
      .where(and(this.store.activeCondition(sessionId), eq(customers.status, 'active')))
      .limit(1);
    return row ?? null;
  }

  /** Rotates a refresh token; the customer must still be active. */
  async rotate(refreshToken: string): Promise<{
    session: StoredSession;
    customer: CustomerRow | null;
    next: IssuedRefresh | null;
    reused: boolean;
  }> {
    const result = await this.store.rotate(refreshToken);
    if (result.reused) return { ...result, customer: null };
    const active = await this.loadActive(result.session.id);
    if (!active) throw new AppError('SESSION_EXPIRED', 'Your session expired. Sign in again.');
    return { ...result, customer: active.customer };
  }

  revokeByRefreshToken(refreshToken: string, reason: string): Promise<StoredSession | null> {
    return this.store.revokeByRefreshToken(refreshToken, reason);
  }

  revokeAll(
    customerId: string,
    reason: string,
    tx: DbOrTx = this.db,
    options: { exceptSessionId?: string } = {},
  ): Promise<void> {
    return this.store.revokeAll(customerId, reason, tx, options);
  }
}
