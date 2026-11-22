import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { AppError } from '../../common/errors/app-error';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { adminSessions, adminUsers } from '../../database/schema';
import { SessionStore, type IssuedRefresh, type StoredSession } from './session-store';

export type { IssuedRefresh } from './session-store';

/** Admin session lifetimes (docs/PLAN.md §10.3). */
export const ADMIN_SESSION_IDLE_MS = 60 * 60 * 1000;
export const ADMIN_SESSION_ABSOLUTE_MS = 12 * 60 * 60 * 1000;

export type AdminRow = typeof adminUsers.$inferSelect;

@Injectable()
export class AdminSessionsService {
  private readonly store: SessionStore;

  constructor(@Inject(DATABASE) private readonly db: Database) {
    this.store = new SessionStore(db, adminSessions, 'adminUserId', {
      idleMs: ADMIN_SESSION_IDLE_MS,
      absoluteMs: ADMIN_SESSION_ABSOLUTE_MS,
    });
  }

  create(
    adminId: string,
    meta: { ip: string | null; userAgent: string | null },
    tx: DbOrTx = this.db,
  ): Promise<IssuedRefresh> {
    return this.store.create(adminId, meta, tx);
  }

  /** The session and admin behind an access token, only if both are still valid. */
  async loadActive(sessionId: string): Promise<{ sessionId: string; admin: AdminRow } | null> {
    const [row] = await this.db
      .select({ sessionId: adminSessions.id, admin: adminUsers })
      .from(adminSessions)
      .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminUserId))
      .where(and(this.store.activeCondition(sessionId), eq(adminUsers.status, 'active')))
      .limit(1);
    return row ?? null;
  }

  /** Rotates a refresh token; the admin must still be active. */
  async rotate(refreshToken: string): Promise<{
    session: StoredSession;
    admin: AdminRow;
    next: IssuedRefresh | null;
    reused: boolean;
  }> {
    const result = await this.store.rotate(refreshToken);
    if (result.reused) {
      return { ...result, admin: await this.adminFor(result.session.ownerId) };
    }
    const active = await this.loadActive(result.session.id);
    if (!active) throw new AppError('SESSION_EXPIRED', 'Your session expired. Sign in again.');
    return { ...result, admin: active.admin };
  }

  revokeByRefreshToken(refreshToken: string, reason: string): Promise<StoredSession | null> {
    return this.store.revokeByRefreshToken(refreshToken, reason);
  }

  revoke(sessionId: string, reason: string, tx: DbOrTx = this.db): Promise<void> {
    return this.store.revoke(sessionId, reason, tx);
  }

  revokeAll(adminId: string, reason: string, tx: DbOrTx = this.db): Promise<void> {
    return this.store.revokeAll(adminId, reason, tx);
  }

  private async adminFor(adminId: string): Promise<AdminRow> {
    const [admin] = await this.db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, adminId))
      .limit(1);
    if (!admin) throw new AppError('TOKEN_INVALID', 'Sign in again to continue.');
    return admin;
  }
}
