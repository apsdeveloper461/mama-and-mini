import { Inject, Injectable, Logger } from '@nestjs/common';
import { ORDER_STATUSES, type OrderStatus } from '@mm/contracts';
import { eq, sql } from 'drizzle-orm';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { emailMessages, orderEvents, orders } from '../../database/schema';
import { sha256 } from '../auth/crypto';
import { EMAIL_SENDER, PermanentEmailError, type EmailSender } from '../email/email.module';
import { JobRunner, PermanentJobError } from '../jobs/job-runner';
import { SettingsService } from '../settings/settings.module';
import { orderStatusEmail } from './order-emails';

export const ORDER_EMAIL_JOB = 'order.status_email';
const MAX_ATTEMPTS = 6;

type EmailPayload = {
  orderId: string;
  status: OrderStatus;
  /** The timeline event the email belongs to: one email per event, however often it's retried. */
  eventId: string;
  customerMessage: string | null;
};

/**
 * Customer emails for each order status (docs/PLAN.md §6.4, §11). Queued in the same transaction
 * as the status change, sent after the response (or by the per-minute tick), retried with backoff,
 * and every outcome is written to the order's timeline.
 */
@Injectable()
export class OrderNotifications {
  private readonly logger = new Logger('OrderEmails');

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly jobs: JobRunner,
    private readonly settings: SettingsService,
    private readonly config: AppConfig,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
  ) {
    this.jobs.register(ORDER_EMAIL_JOB, (payload, ctx) => this.send(payload, ctx.attempt));
  }

  /** Whether the store sends the customer an email for this status (Settings → Emails). */
  async enabled(status: OrderStatus): Promise<boolean> {
    const toggles = await this.settings.get('notifications.orderEmails');
    return toggles[status];
  }

  /** Call inside the status-change transaction. Returns the job to run after the response. */
  async queue(
    tx: DbOrTx,
    input: { orderId: string; status: OrderStatus; eventId: string; customerMessage?: string },
  ): Promise<string | null> {
    const payload: EmailPayload = {
      orderId: input.orderId,
      status: input.status,
      eventId: input.eventId,
      customerMessage: input.customerMessage?.trim() || null,
    };
    const jobId = await this.jobs.enqueue(tx, {
      type: ORDER_EMAIL_JOB,
      payload,
      idempotencyKey: `order_email:${input.eventId}`,
      maxAttempts: MAX_ATTEMPTS,
    });
    await tx.insert(orderEvents).values({
      orderId: input.orderId,
      type: 'email_queued',
      actorType: 'system',
      actorDisplay: 'System',
      metadata: { status: input.status, forEventId: input.eventId },
    });
    return jobId;
  }

  private async send(raw: Record<string, unknown>, attempt: number): Promise<void> {
    const payload = parsePayload(raw);
    const [order] = await this.db
      .select()
      .from(orders)
      .where(eq(orders.id, payload.orderId))
      .limit(1);
    if (!order) throw new PermanentJobError('Order not found');

    const key = `order_email:${payload.eventId}`;
    const zone = order.zoneSnapshot as { etaMinDays?: number; etaMaxDays?: number };
    const message = orderStatusEmail({
      status: payload.status,
      name: order.customerName.split(' ')[0] || order.customerName,
      orderNumber: order.orderNumber,
      totalMinor: order.totalMinor,
      trackLink: `${this.config.env.STOREFRONT_APP_URL}/track?order=${encodeURIComponent(order.orderNumber)}`,
      courier:
        order.courierName && order.trackingNumber
          ? { name: order.courierName, trackingNumber: order.trackingNumber }
          : null,
      etaDays:
        zone.etaMinDays !== undefined && zone.etaMaxDays !== undefined
          ? { min: zone.etaMinDays, max: zone.etaMaxDays }
          : null,
      customerMessage: payload.customerMessage,
      // Reviews are written from the account, so only orders placed while signed in get the link.
      reviewLink: order.customerId ? `${this.config.env.STOREFRONT_APP_URL}/account/reviews` : null,
    });

    await this.db
      .insert(emailMessages)
      .values({
        template: `order_${payload.status}`,
        recipientType: 'order',
        recipientId: order.customerId,
        toHash: sha256(order.email.trim().toLowerCase()),
        entityType: 'order',
        entityId: order.id,
        idempotencyKey: key,
      })
      .onConflictDoNothing({ target: emailMessages.idempotencyKey });

    try {
      const { providerId } = await this.email.send({
        from: this.config.env.EMAIL_FROM_ORDERS,
        to: order.email,
        ...message,
        ...(this.config.env.EMAIL_REPLY_TO ? { replyTo: this.config.env.EMAIL_REPLY_TO } : {}),
        idempotencyKey: key,
      });
      await this.db.transaction(async (tx) => {
        await tx
          .update(emailMessages)
          .set({
            status: 'sent',
            providerId,
            sentAt: new Date(),
            attempts: sql`${emailMessages.attempts} + 1`,
            lastError: null,
          })
          .where(eq(emailMessages.idempotencyKey, key));
        await tx.insert(orderEvents).values({
          orderId: order.id,
          type: 'email_sent',
          actorType: 'system',
          actorDisplay: 'System',
          metadata: {
            status: payload.status,
            forEventId: payload.eventId,
            subject: message.subject,
          },
        });
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const permanent = error instanceof PermanentEmailError || attempt >= MAX_ATTEMPTS;
      await this.db.transaction(async (tx) => {
        await tx
          .update(emailMessages)
          .set({
            attempts: sql`${emailMessages.attempts} + 1`,
            lastError: reason.slice(0, 500),
            ...(permanent ? { status: 'failed' as const } : {}),
          })
          .where(eq(emailMessages.idempotencyKey, key));
        if (permanent) {
          await tx.insert(orderEvents).values({
            orderId: order.id,
            type: 'email_failed',
            actorType: 'system',
            actorDisplay: 'System',
            metadata: {
              status: payload.status,
              forEventId: payload.eventId,
              reason: reason.slice(0, 200),
            },
          });
        }
      });
      if (permanent) throw new PermanentJobError(reason);
      this.logger.warn({ orderId: order.id, attempt }, 'Order email failed; the job will retry');
      throw error;
    }
  }
}

function parsePayload(raw: Record<string, unknown>): EmailPayload {
  const { orderId, status, eventId, customerMessage } = raw;
  if (
    typeof orderId !== 'string' ||
    typeof eventId !== 'string' ||
    !(ORDER_STATUSES as readonly unknown[]).includes(status)
  ) {
    throw new PermanentJobError('Invalid order email payload');
  }
  return {
    orderId,
    eventId,
    status: status as OrderStatus,
    customerMessage: typeof customerMessage === 'string' ? customerMessage : null,
  };
}
