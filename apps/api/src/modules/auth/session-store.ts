import { and, eq, gt, isNull, ne, or, type SQL } from 'drizzle-orm';
import { AppError } from '../../common/errors/app-error';
import type { Database, DbOrTx } from '../../database/database.module';
import { uuidv7 } from '../../database/ids';
import { adminSessions, customerSessions } from '../../database/schema';
import { randomToken, sha256 } from './crypto';

/** Parallel requests may present the just-rotated refresh token; accept it briefly. */
export const REFRESH_GRACE_MS = 10_000;

export interface SessionPolicy {
  /** Sliding lifetime: each refresh extends the session by this much (capped by the absolute one). */
  idleMs: number;
  absoluteMs: number;
}

export interface IssuedRefresh {
  sessionId: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

/** A session row with its owner (admin or customer) under one name. */
export interface StoredSession {
  id: string;
  ownerId: string;
  familyId: string;
  rotatedAt: Date | null;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
}

export interface RotateResult {
  session: StoredSession;
  /** Null inside the grace window: the caller keeps using the refresh token it already has. */
  next: IssuedRefresh | null;
  /** A rotated token was presented again after the grace window; the session is now revoked. */
  reused: boolean;
}

type SessionTable = typeof adminSessions | typeof customerSessions;
type OwnerKey = 'adminUserId' | 'customerId';

/**
 * Opaque, rotating refresh tokens (docs/PLAN.md §10.3), shared by admin and customer sessions. Only
 * SHA-256 hashes are stored; reuse of a rotated token outside the grace window means it was copied,
 * so the whole session is revoked.
 *
 * Both tables share the column set from `sessionColumns()` and differ only in the owner column, so
 * the queries below are written once against the common columns.
 */
export class SessionStore {
  /** Typed as the admin table for the shared columns; the owner column is handled via `ownerKey`. */
  private readonly t: typeof adminSessions;

  constructor(
    private readonly db: Database,
    table: SessionTable,
    private readonly ownerKey: OwnerKey,
    private readonly policy: SessionPolicy,
  ) {
    this.t = table as unknown as typeof adminSessions;
  }

  private get owner() {
    return (this.t as unknown as Record<OwnerKey, typeof adminSessions.adminUserId>)[this.ownerKey];
  }

  /** Conditions for "this session is usable right now". */
  activeCondition(sessionId: string, now = new Date()): SQL {
    return and(
      eq(this.t.id, sessionId),
      isNull(this.t.revokedAt),
      gt(this.t.idleExpiresAt, now),
      gt(this.t.absoluteExpiresAt, now),
    )!;
  }

  async create(
    ownerId: string,
    meta: { ip: string | null; userAgent: string | null },
    tx: DbOrTx = this.db,
  ): Promise<IssuedRefresh> {
    const now = Date.now();
    const id = uuidv7();
    const refreshToken = randomToken();
    const absolute = new Date(now + this.policy.absoluteMs);
    const idle = new Date(Math.min(now + this.policy.idleMs, absolute.getTime()));
    const values = {
      id,
      [this.ownerKey]: ownerId,
      refreshHash: sha256(refreshToken),
      familyId: id,
      idleExpiresAt: idle,
      absoluteExpiresAt: absolute,
      ip: meta.ip,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    } as typeof adminSessions.$inferInsert;
    await tx.insert(this.t).values(values);
    return { sessionId: id, refreshToken, refreshExpiresAt: idle };
  }

  async rotate(refreshToken: string): Promise<RotateResult> {
    const hash = sha256(refreshToken);
    const current = await this.findOne(eq(this.t.refreshHash, hash));

    if (!current) {
      const previous = await this.findOne(eq(this.t.previousRefreshHash, hash));
      if (!previous) throw new AppError('TOKEN_INVALID', 'Sign in again to continue.');
      const withinGrace =
        previous.rotatedAt !== null &&
        Date.now() - previous.rotatedAt.getTime() <= REFRESH_GRACE_MS;
      if (!withinGrace || previous.revokedAt) {
        await this.revoke(previous.id, 'refresh_token_reuse');
        return { session: previous, next: null, reused: true };
      }
      assertUsable(previous);
      return { session: previous, next: null, reused: false };
    }

    assertUsable(current);
    const now = Date.now();
    const nextToken = randomToken();
    const idle = new Date(Math.min(now + this.policy.idleMs, current.absoluteExpiresAt.getTime()));
    const updated = await this.db
      .update(this.t)
      .set({
        previousRefreshHash: hash,
        refreshHash: sha256(nextToken),
        rotatedAt: new Date(now),
        lastUsedAt: new Date(now),
        idleExpiresAt: idle,
      })
      .where(and(eq(this.t.id, current.id), eq(this.t.refreshHash, hash)))
      .returning({ id: this.t.id });

    // Another request rotated it first: treat this one as inside the grace window.
    if (updated.length === 0) return { session: current, next: null, reused: false };
    return {
      session: { ...current, idleExpiresAt: idle },
      next: { sessionId: current.id, refreshToken: nextToken, refreshExpiresAt: idle },
      reused: false,
    };
  }

  async revokeByRefreshToken(refreshToken: string, reason: string): Promise<StoredSession | null> {
    const hash = sha256(refreshToken);
    const rows = await this.db
      .update(this.t)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(
        and(
          isNull(this.t.revokedAt),
          or(eq(this.t.refreshHash, hash), eq(this.t.previousRefreshHash, hash)),
        ),
      )
      .returning();
    return rows[0] ? this.toStored(rows[0]) : null;
  }

  async revoke(sessionId: string, reason: string, tx: DbOrTx = this.db): Promise<void> {
    await tx
      .update(this.t)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(and(eq(this.t.id, sessionId), isNull(this.t.revokedAt)));
  }

  /** Every session of one owner, optionally keeping the current one. */
  async revokeAll(
    ownerId: string,
    reason: string,
    tx: DbOrTx = this.db,
    options: { exceptSessionId?: string } = {},
  ): Promise<void> {
    const except = options.exceptSessionId;
    await tx
      .update(this.t)
      .set({ revokedAt: new Date(), revokeReason: reason })
      .where(
        and(
          eq(this.owner, ownerId),
          isNull(this.t.revokedAt),
          ...(except ? [ne(this.t.id, except)] : []),
        ),
      );
  }

  private async findOne(condition: SQL): Promise<StoredSession | null> {
    const [row] = await this.db.select().from(this.t).where(condition).limit(1);
    return row ? this.toStored(row) : null;
  }

  private toStored(row: typeof adminSessions.$inferSelect): StoredSession {
    return {
      id: row.id,
      ownerId: (row as unknown as Record<OwnerKey, string>)[this.ownerKey],
      familyId: row.familyId,
      rotatedAt: row.rotatedAt,
      idleExpiresAt: row.idleExpiresAt,
      absoluteExpiresAt: row.absoluteExpiresAt,
      revokedAt: row.revokedAt,
    };
  }
}

function assertUsable(session: StoredSession): void {
  const now = Date.now();
  if (
    session.revokedAt ||
    session.idleExpiresAt.getTime() <= now ||
    session.absoluteExpiresAt.getTime() <= now
  ) {
    throw new AppError('SESSION_EXPIRED', 'Your session expired. Sign in again.');
  }
}
