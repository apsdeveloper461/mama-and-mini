import { Inject, Injectable } from '@nestjs/common';
import type { AdminRole } from '@mm/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { AppError } from '../../common/errors/app-error';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database } from '../../database/database.module';
import { adminInvites, adminUsers } from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { EMAIL_SENDER, type EmailSender } from '../email/email.module';
import { inviteEmail } from './auth-emails';
import { randomToken, sha256 } from './crypto';

export interface InviteResult {
  adminId: string;
  expiresAt: Date;
}

/**
 * Admin accounts are created only by invitation (no sign-up endpoint). The first Owner is invited
 * by the bootstrap CLI; later admins by an Owner from the Team screen (docs/PLAN.md §10.4).
 */
@Injectable()
export class AdminInvitesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly config: AppConfig,
    private readonly audit: AuditService,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
  ) {}

  async invite(input: {
    email: string;
    name: string;
    role: AdminRole;
    invitedBy: { id: string | null; display: string };
    validForHours: number;
  }): Promise<InviteResult> {
    const email = input.email.trim().toLowerCase();
    const token = randomToken();
    const expiresAt = new Date(Date.now() + input.validForHours * 3_600_000);

    const adminId = await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(adminUsers)
        .where(sql`lower(${adminUsers.email}) = ${email}`)
        .limit(1)
        .for('update');
      if (existing && existing.status !== 'invited') {
        throw new AppError('CONFLICT', 'An admin with this email already exists.');
      }
      const id =
        existing?.id ??
        (
          await tx
            .insert(adminUsers)
            .values({
              email,
              name: input.name,
              role: input.role,
              status: 'invited',
              createdBy: input.invitedBy.id,
            })
            .returning({ id: adminUsers.id })
        )[0]!.id;
      if (existing) {
        await tx
          .update(adminUsers)
          .set({ name: input.name, role: input.role })
          .where(eq(adminUsers.id, id));
        // A new invite replaces any unused older link.
        await tx
          .update(adminInvites)
          .set({ consumedAt: new Date() })
          .where(and(eq(adminInvites.adminUserId, id), sql`${adminInvites.consumedAt} IS NULL`));
      }
      await tx.insert(adminInvites).values({
        adminUserId: id,
        tokenHash: sha256(token),
        expiresAt,
        createdBy: input.invitedBy.id,
      });
      await this.audit.record(
        {
          actor: {
            type: input.invitedBy.id ? 'admin' : 'system',
            id: input.invitedBy.id,
            display: input.invitedBy.display,
          },
          action: 'admin_user.invited',
          entityType: 'admin_user',
          entityId: id,
          changes: { role: input.role },
        },
        tx,
      );
      return id;
    });

    const link = `${this.config.env.ADMIN_APP_URL}/accept-invite?token=${encodeURIComponent(token)}`;
    const message = inviteEmail({
      name: input.name,
      link,
      invitedBy: input.invitedBy.display,
      expiresAt,
    });
    await this.email.send({
      from: this.config.env.EMAIL_FROM_SECURITY,
      to: email,
      ...message,
      idempotencyKey: `admin-invite:${adminId}:${sha256(token).slice(0, 12)}`,
    });
    return { adminId, expiresAt };
  }

  /** First Owner only: refuses when an active Owner already exists. */
  async bootstrapOwner(email: string, name: string): Promise<InviteResult> {
    const [owner] = await this.db
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(and(eq(adminUsers.role, 'owner'), eq(adminUsers.status, 'active')))
      .limit(1);
    if (owner) {
      throw new AppError(
        'CONFLICT',
        'An active Owner already exists. Invite more admins from the Team screen.',
      );
    }
    return this.invite({
      email,
      name,
      role: 'owner',
      invitedBy: { id: null, display: 'Mama & Mini setup' },
      validForHours: 24,
    });
  }
}
