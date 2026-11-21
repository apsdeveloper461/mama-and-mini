import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { AppError } from '../../common/errors/app-error';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { uuidv7 } from '../../database/ids';
import { adminSessions, adminUsers } from '../../database/schema';
import { randomToken, sha256 } from './crypto';

/** Admin session lifetimes (docs/PLAN.md §10.3). */
export const ADMIN_SESSION_IDLE_MS = 60 * 60 * 1000;
export const ADMIN_SESSION_ABSOLUTE_MS = 12 * 60 * 60 * 1000;
/** Parallel requests may present the just-rotated refresh token; accept it briefly. */
export const REFRESH_GRACE_MS = 10_000;

export type AdminRow = typeof adminUsers.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;

export interface IssuedRefresh {
  sessionId: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

@Injectable()
export class AdminSessionsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async create(
    adminId: string,
    meta: { ip: string | null; userAgent: string | null },
    tx: DbOrTx = this.db,
  ): Promise<IssuedRefresh> {
    const now = Date.now();
    const id = uuidv7();
    const refreshToken = randomToken();
    const absolute = new Date(now + ADMIN_SESSION_ABSOLUTE_MS);
    const idle = new Date(Math.min(now + ADMIN_SESSION_IDLE_MS, absolute.getTime()));
    await tx.insert(adminSessions).values({
      id,
      adminUserId: adminId,
      refreshHash: sha256(refreshToken),
      familyId: id,
      idleExpiresAt: idle,
      absoluteExpiresAt: absolute,
      ip: meta.ip,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    });
    return { sessionId: id, refreshToken, refreshExpiresAt: idle };
  }

  /** The session and admin behind an access token, only if both are still valid. */
  async loadActive(
    sessionId: string,
  ): Promise<{ session: AdminSessionRow; admin: AdminRow } | null> {
    const now = new Date();
    const [row] = await this.db
      .select({ session: adminSessions, admin: adminUsers })
      .from(adminSessions)
      .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminUserId))
      .where(
        and(
          eq(adminSessions.id, sessionId),
          isNull(adminSessions.revokedAt),
          gt(adminSessions.idleExpiresAt, now),
          gt(adminSessions.absoluteExpiresAt, now),
          eq(adminUsers.status, 'active'),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /**
   * Rotates a refresh token. Reuse of an already-rotated token outside the grace window means it
   * was copied — the whole session is revoked (docs/PLAN.md §10.3).
   */
  async rotate(refreshToken: string): Promise<{
    session: AdminSessionRow;
    admin: AdminRow;
    next: IssuedRefresh | null;
    reused: boolean;
  }> {
    const hash = sha256(refreshToken);
    const [current] = await this.db
      .select()
      .from(adminSessions)
      .where(eq(adminSessions.refreshHash, hash))
      .limit(1);

    if (!current) {
      const [previous] = await this.db
        .select()
        .from(adminSessions)
        .where(eq(adminSessions.previousRefreshHash, hash))
        .limit(1);
      if (!previous) throw new AppError('TOKEN_INVALID', 'Sign in again to continue.');
      const withinGrace =
        previous.rotatedAt !== null &&
        Date.now() - previous.rotatedAt.getTime() <= REFRESH_GRACE_MS;
      if (!withinGrace || previous.revokedAt) {
        await this.revoke(previous.id, 'refresh_token_reuse');
        return {
          session: previous,
          admin: await this.adminFor(previous),
          next: null,
          reused: true,
        };
      }
      const active = await this.loadActive(previous.id);
      if (!active) throw new AppError('SESSION_EXPIRED', 'Your session expired. Sign in again.');
      return { ...active, next: null, reused: false };
    }

    const active = await this.loadActive(current.id);
    if (!active) throw new AppError('SESSION_EXPIRED', 'Your session expired. Sign in again.');

    const now = Date.now();
    const nextToken = randomToken();
    const idle = new Date(
      Math.min(now + ADMIN_SESSION_IDLE_MS, current.absoluteExpiresAt.getTime()),
    );
    const updated = await this.db
      .update(adminSessions)
      .set({
        previousRefreshHash: hash,
        refreshHash: sha256(nextToken),
        rotatedAt: new Date(now),
        lastUsedAt: new Date(now),
        idleExpiresAt: idle,
      })
      .where(and(eq(adminSessions.id, current.id), eq(adminSessions.refreshHash, hash)))
      .returning({ id: adminSessions.id });

    // Another request rotated it first: treat this one as inside the grace window.
    if (updated.length === 0) return { ...active, next: null, reused: false };
    return {
      ...active,
      next: { sessionId: current.id, refreshToken: nextToken, refreshExpiresAt: idle },
      reused: false,
    };
  }

  async revokeByRefreshToken(
    refreshToken: string,
    reason: string,
  ): Promise<AdminSessionRow | null> {
    const hash = sha256(refreshToken);
    const [session] = await this.db
      .update(adminSessions)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(
        and(
          isNull(adminSessions.revokedAt),
          sql`(${adminSessions.refreshHash} = ${hash} OR ${adminSessions.previousRefreshHash} = ${hash})`,
        ),
      )
      .returning();
    return session ?? null;
  }

  async revoke(sessionId: string, reason: string, tx: DbOrTx = this.db): Promise<void> {
    await tx
      .update(adminSessions)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(and(eq(adminSessions.id, sessionId), isNull(adminSessions.revokedAt)));
  }

  async revokeAll(adminId: string, reason: string, tx: DbOrTx = this.db): Promise<void> {
    await tx
      .update(adminSessions)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(and(eq(adminSessions.adminUserId, adminId), isNull(adminSessions.revokedAt)));
  }

  private async adminFor(session: AdminSessionRow): Promise<AdminRow> {
    const [admin] = await this.db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, session.adminUserId))
      .limit(1);
    if (!admin) throw new AppError('TOKEN_INVALID', 'Sign in again to continue.');
    return admin;
  }
}
