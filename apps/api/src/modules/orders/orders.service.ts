import { Inject, Injectable } from '@nestjs/common';
import {
  CUSTOMER_CANCELLABLE,
  MY_CANCEL_REASON_LABELS,
  ORDER_STATUS_LABELS,
  ORDER_TRANSITIONS,
  ORDER_VIEWS,
  ORDER_VIEW_STATUSES,
  REFUND_METHOD_LABELS,
  adminOrderListQuerySchema,
  canTransition,
  orderAddressUpdateSchema,
  orderCorrectionSchema,
  orderCourierUpdateSchema,
  orderStatusChangeSchema,
  pageMeta,
  transitionNeedsReason,
  transitionPermission,
  type AdminOrder,
  type AdminOrderList,
  type MyCancelReason,
  type OrderStatus,
  type OrderView,
  type PhoneCodBlock,
} from '@mm/contracts';
import { formatDateTimePK, formatPhonePK } from '@mm/utils';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { z } from 'zod';
import { toCsv } from '../../common/csv';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import {
  blockedContacts,
  cities,
  customers,
  inventoryMovements,
  orderEvents,
  orderItems,
  orders,
  productVariants,
  promoCodes,
  promoRedemptions,
  regions,
  type ShippingAddressSnapshot,
} from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { fieldProblem } from '../catalog/catalog-errors';
import { contactHash } from '../checkout/checkout.service';
import { runAfterResponse } from '../jobs/jobs.module';
import { JobRunner } from '../jobs/job-runner';
import { MEDIA_BUCKET, OBJECT_STORAGE, type ObjectStorage } from '../media/storage';
import { SettingsService } from '../settings/settings.module';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';
import { promoCodeOf } from '../promotions/promo-engine';
import { OrderNotifications } from './order-notifications';

type ListQuery = z.output<typeof adminOrderListQuerySchema>;
type StatusChange = z.output<typeof orderStatusChangeSchema>;
type Correction = z.output<typeof orderCorrectionSchema>;
type AddressUpdate = z.output<typeof orderAddressUpdateSchema>;
type CourierUpdate = z.output<typeof orderCourierUpdateSchema>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;
type OrderRow = typeof orders.$inferSelect;

/** The timestamp column each status sets when an order reaches it. */
const REACHED_AT: Partial<Record<OrderStatus, keyof OrderRow>> = {
  confirmed: 'confirmedAt',
  packed: 'packedAt',
  shipped: 'shippedAt',
  delivered: 'deliveredAt',
  cancelled: 'cancelledAt',
};

/** Before the courier has it, staff can still fix the address. */
const ADDRESS_EDITABLE: OrderStatus[] = ['pending_confirmation', 'confirmed', 'packed'];

/** Units in the order. Spelled out: in a subquery Drizzle leaves column names unqualified. */
const itemCount = sql<number>`(
  SELECT coalesce(sum(oi.quantity), 0)::int FROM order_items oi
   WHERE oi.order_id = "orders"."id")`;

/**
 * The admin order workflow (docs/PLAN.md §3.5, §6.4). Every status change is checked against the
 * status table, applied only if nobody changed the order meanwhile (version check), and recorded
 * on the order's timeline together with its stock, promo and email side effects — all in one
 * transaction.
 */
@Injectable()
export class OrdersService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly notifications: OrderNotifications,
    private readonly jobs: JobRunner,
    private readonly revalidator: StorefrontRevalidator,
  ) {}

  // ── Reading ──────────────────────────────────────────────────────────────

  async list(query: ListQuery): Promise<AdminOrderList> {
    const { confirmationSlaHours } = await this.settings.get('checkout.cod');
    const overdueBefore = new Date(Date.now() - confirmationSlaHours * 3_600_000);

    const filters: SQL[] = [];
    if (query.view) filters.push(inArray(orders.status, [...ORDER_VIEW_STATUSES[query.view]]));
    if (query.status) filters.push(eq(orders.status, query.status));
    const search = searchFilter(query.q);
    if (search) filters.push(search);
    const where = filters.length > 0 ? and(...filters) : undefined;
    // A queue is worked oldest first; "all orders" shows the newest first.
    const order = query.view ? asc(orders.placedAt) : desc(orders.placedAt);

    const [rows, total, byStatus, overdue] = await Promise.all([
      this.db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          placedAt: orders.placedAt,
          customerName: orders.customerName,
          phoneE164: orders.phoneE164,
          address: orders.shippingAddress,
          totalMinor: orders.totalMinor,
          riskFlags: orders.riskFlags,
          itemCount,
        })
        .from(orders)
        .where(where)
        .orderBy(order, asc(orders.orderNumber))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(orders).where(where),
      this.db
        .select({ status: orders.status, total: count() })
        .from(orders)
        .where(
          inArray(
            orders.status,
            ORDER_VIEWS.flatMap((view) => ORDER_VIEW_STATUSES[view]),
          ),
        )
        .groupBy(orders.status),
      this.db
        .select({ total: count() })
        .from(orders)
        .where(and(eq(orders.status, 'pending_confirmation'), lt(orders.placedAt, overdueBefore))),
    ]);

    const perStatus = new Map(byStatus.map((row) => [row.status, row.total]));
    const counts = Object.fromEntries(
      ORDER_VIEWS.map((view) => [
        view,
        ORDER_VIEW_STATUSES[view].reduce((sum, status) => sum + (perStatus.get(status) ?? 0), 0),
      ]),
    ) as Record<OrderView, number>;

    return {
      data: rows.map((row) => ({
        id: row.id,
        orderNumber: row.orderNumber,
        status: row.status,
        placedAt: row.placedAt.toISOString(),
        customerName: row.customerName,
        phoneE164: row.phoneE164,
        city: row.address.city,
        itemCount: row.itemCount,
        totalMinor: row.totalMinor,
        riskFlags: row.riskFlags,
        overdue: row.status === 'pending_confirmation' && row.placedAt < overdueBefore,
      })),
      meta: pageMeta(query.page, query.pageSize, total[0]?.total ?? 0),
      counts,
      overdueCount: overdue[0]?.total ?? 0,
    };
  }

  async get(orderNumber: string, admin: AdminPrincipal): Promise<AdminOrder> {
    const order = await this.byNumber(orderNumber);
    return this.view(order, admin);
  }

  async exportCsv(query: ListQuery): Promise<string> {
    const filters: SQL[] = [];
    if (query.view) filters.push(inArray(orders.status, [...ORDER_VIEW_STATUSES[query.view]]));
    if (query.status) filters.push(eq(orders.status, query.status));
    const search = searchFilter(query.q);
    if (search) filters.push(search);
    const rows = await this.db
      .select({ order: orders, itemCount })
      .from(orders)
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(asc(orders.placedAt))
      .limit(5_000);
    // Columns couriers ask for when booking, plus what the team needs for reconciliation.
    return toCsv(
      [
        'Order',
        'Placed',
        'Status',
        'Customer',
        'Phone',
        'City',
        'Area',
        'Address',
        'Landmark',
        'Items',
        'COD amount (Rs)',
        'Courier',
        'Tracking number',
        'Customer note',
      ],
      rows.map(({ order, itemCount: items }) => {
        const address = order.shippingAddress;
        return [
          order.orderNumber,
          formatDateTimePK(order.placedAt),
          ORDER_STATUS_LABELS[order.status],
          address.fullName,
          formatPhonePK(address.phoneE164),
          address.city,
          address.area,
          address.line1,
          address.landmark ?? '',
          items,
          order.totalMinor / 100,
          order.courierName ?? '',
          order.trackingNumber ?? '',
          order.customerNote ?? '',
        ];
      }),
    );
  }

  // ── Status changes ───────────────────────────────────────────────────────

  async changeStatus(
    orderNumber: string,
    input: StatusChange,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminOrder> {
    const order = await this.byNumber(orderNumber);
    const from = order.status;
    const to = input.to;

    if (!canTransition(from, to)) {
      throw new AppError(
        'INVALID_STATUS_TRANSITION',
        `An order that is ${ORDER_STATUS_LABELS[from].toLowerCase()} can't be moved to ${ORDER_STATUS_LABELS[to].toLowerCase()}.`,
      );
    }
    if (!admin.permissions.includes(transitionPermission(from, to))) {
      throw AppError.forbidden('Only a store manager or owner can cancel a packed order.');
    }
    if (transitionNeedsReason(from, to) && input.note.length < 3) {
      throw fieldProblem('VALIDATION_FAILED', 'note', 'Add a short reason for the team');
    }
    if (to === 'return_requested') {
      const endsAt = await this.returnWindowEnd(order);
      if (!endsAt || endsAt.getTime() < Date.now()) {
        throw new AppError(
          'INVALID_STATUS_TRANSITION',
          'The return window for this order has closed. Use a correction if an exception was agreed.',
        );
      }
    }

    const items = await this.db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const decisions = new Map((input.items ?? []).map((item) => [item.orderItemId, item.decision]));
    if (to === 'returned') {
      const missing = items.filter((item) => !decisions.has(item.id));
      if (missing.length > 0 || decisions.size !== items.length) {
        throw fieldProblem(
          'VALIDATION_FAILED',
          'items',
          'Choose whether each returned item goes back to stock or is written off',
        );
      }
    }
    if (to === 'refunded' && input.refund && input.refund.amountMinor > order.totalMinor) {
      throw fieldProblem(
        'VALIDATION_FAILED',
        'refund.amountMinor',
        "The refund can't be more than the order total",
      );
    }

    const changedVariants: string[] = [];
    const jobId = await this.db.transaction(async (tx) => {
      const reachedAt = REACHED_AT[to];
      const [updated] = await tx
        .update(orders)
        .set({
          status: to,
          version: sql`${orders.version} + 1`,
          ...(reachedAt ? { [reachedAt]: new Date() } : {}),
          ...(to === 'shipped'
            ? { courierName: input.courierName!, trackingNumber: input.trackingNumber! }
            : {}),
          ...(to === 'delivered' && from === 'shipped'
            ? { paymentStatus: 'collected' as const }
            : {}),
          ...(to === 'refunded'
            ? {
                paymentStatus:
                  input.refund!.amountMinor < order.totalMinor
                    ? ('partially_refunded' as const)
                    : ('refunded' as const),
              }
            : {}),
        })
        .where(
          and(
            eq(orders.id, order.id),
            eq(orders.status, from),
            eq(orders.version, input.expectedVersion),
          ),
        )
        .returning({ id: orders.id });
      if (!updated) throw stale();

      if (to === 'cancelled') {
        for (const item of items) {
          if (!item.variantId) continue;
          await this.restock(tx, item.variantId, item.quantity, 'order_cancelled', order.id, {
            type: 'admin',
            id: admin.adminId,
          });
          changedVariants.push(item.variantId);
        }
        await this.releasePromo(tx, order.id);
      }
      if (to === 'returned') {
        for (const item of items) {
          const decision = decisions.get(item.id)!;
          await tx
            .update(orderItems)
            .set({ restockDecision: decision })
            .where(eq(orderItems.id, item.id));
          if (decision === 'restock' && item.variantId) {
            await this.restock(tx, item.variantId, item.quantity, 'return_restock', order.id, {
              type: 'admin',
              id: admin.adminId,
            });
            changedVariants.push(item.variantId);
          }
        }
      }

      const metadata: Record<string, unknown> = {};
      if (to === 'shipped') {
        metadata.courierName = input.courierName;
        metadata.trackingNumber = input.trackingNumber;
      }
      if (to === 'returned') metadata.items = Object.fromEntries(decisions);
      if (to === 'refunded') {
        metadata.refund = {
          ...input.refund,
          methodLabel: REFUND_METHOD_LABELS[input.refund!.method],
        };
      }
      const [event] = await tx
        .insert(orderEvents)
        .values({
          orderId: order.id,
          type: 'status_changed',
          fromStatus: from,
          toStatus: to,
          actorType: 'admin',
          actorId: admin.adminId,
          actorDisplay: admin.name,
          internalNote: input.note || null,
          customerMessage: input.notifyCustomer ? input.customerMessage || null : null,
          metadata,
          requestId: request.id,
        })
        .returning({ id: orderEvents.id });

      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: 'order.status_change',
          entityType: 'order',
          entityId: order.id,
          changes: { from, to, orderNumber: order.orderNumber },
          request,
        },
        tx,
      );

      if (!input.notifyCustomer || !(await this.notifications.enabled(to))) return null;
      return this.notifications.queue(tx, {
        orderId: order.id,
        status: to,
        eventId: event!.id,
        customerMessage: input.customerMessage,
      });
    });

    runAfterResponse(this.jobs, [jobId]);
    if (changedVariants.length > 0) await this.revalidator.variantsChanged(changedVariants);
    return this.get(order.orderNumber, admin);
  }

  /** Owner fix for a mistake: any status, note required, no stock or email side effects. */
  async correct(
    orderNumber: string,
    input: Correction,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminOrder> {
    const order = await this.byNumber(orderNumber);
    if (order.status === input.to) {
      throw fieldProblem('VALIDATION_FAILED', 'to', 'The order already has this status');
    }
    await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(orders)
        .set({ status: input.to, version: sql`${orders.version} + 1` })
        .where(and(eq(orders.id, order.id), eq(orders.version, input.expectedVersion)))
        .returning({ id: orders.id });
      if (!updated) throw stale();
      await tx.insert(orderEvents).values({
        orderId: order.id,
        type: 'correction',
        fromStatus: order.status,
        toStatus: input.to,
        actorType: 'admin',
        actorId: admin.adminId,
        actorDisplay: admin.name,
        internalNote: input.note,
        requestId: request.id,
      });
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: 'order.correction',
          entityType: 'order',
          entityId: order.id,
          changes: { from: order.status, to: input.to, orderNumber: order.orderNumber },
          request,
        },
        tx,
      );
    });
    return this.get(order.orderNumber, admin);
  }

  /**
   * The customer cancels their own order before it is packed (PLAN §3.4, §6.3): same side effects
   * as a staff cancel (stock back, promo released, email), recorded as the customer's action.
   * `expectedStatus` is what the customer was looking at, so a stale page can't cancel an order
   * that was packed in the meantime.
   */
  async cancelByCustomer(
    orderNumber: string,
    customerId: string,
    input: { reason: MyCancelReason; expectedStatus: OrderStatus },
    request: RequestMeta,
  ): Promise<void> {
    const [order] = await this.db
      .select()
      .from(orders)
      .where(
        and(eq(orders.orderNumber, orderNumber.toUpperCase()), eq(orders.customerId, customerId)),
      )
      .limit(1);
    if (!order) throw AppError.notFound('Order not found.');
    if (!CUSTOMER_CANCELLABLE.includes(order.status) || order.status !== input.expectedStatus) {
      throw new AppError(
        'INVALID_STATUS_TRANSITION',
        order.status === 'cancelled'
          ? 'This order is already cancelled.'
          : 'This order is already being packed, so it can no longer be cancelled here. Message us on WhatsApp and we will help.',
      );
    }

    const items = await this.db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const changedVariants: string[] = [];
    const jobId = await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(orders)
        .set({ status: 'cancelled', version: sql`${orders.version} + 1`, cancelledAt: new Date() })
        .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
        .returning({ id: orders.id });
      if (!updated) throw stale();
      for (const item of items) {
        if (!item.variantId) continue;
        await this.restock(tx, item.variantId, item.quantity, 'order_cancelled', order.id, {
          type: 'customer',
          id: customerId,
        });
        changedVariants.push(item.variantId);
      }
      await this.releasePromo(tx, order.id);
      const [event] = await tx
        .insert(orderEvents)
        .values({
          orderId: order.id,
          type: 'status_changed',
          fromStatus: order.status,
          toStatus: 'cancelled',
          actorType: 'customer',
          actorId: customerId,
          actorDisplay: `${order.customerName} (customer)`,
          internalNote: `Cancelled by the customer: ${MY_CANCEL_REASON_LABELS[input.reason]}`,
          metadata: { reason: input.reason },
          requestId: request.id,
        })
        .returning({ id: orderEvents.id });
      if (!(await this.notifications.enabled('cancelled'))) return null;
      return this.notifications.queue(tx, {
        orderId: order.id,
        status: 'cancelled',
        eventId: event!.id,
      });
    });
    runAfterResponse(this.jobs, [jobId]);
    await this.revalidator.variantsChanged(changedVariants);
  }

  // ── Other changes ────────────────────────────────────────────────────────

  async addNote(
    orderNumber: string,
    note: string,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminOrder> {
    const order = await this.byNumber(orderNumber);
    await this.db.insert(orderEvents).values({
      orderId: order.id,
      type: 'note_added',
      actorType: 'admin',
      actorId: admin.adminId,
      actorDisplay: admin.name,
      internalNote: note,
      requestId: request.id,
    });
    return this.view(order, admin);
  }

  async updateAddress(
    orderNumber: string,
    input: AddressUpdate,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminOrder> {
    const order = await this.byNumber(orderNumber);
    if (!ADDRESS_EDITABLE.includes(order.status)) {
      throw new AppError(
        'CONFLICT',
        'The parcel is already with the courier. Ask the courier to update the address.',
      );
    }
    const [city] = await this.db
      .select({ id: cities.id, name: cities.name, region: regions.name })
      .from(cities)
      .innerJoin(regions, eq(regions.id, cities.regionId))
      .where(and(eq(cities.id, input.cityId), eq(cities.isActive, true), isNotNull(cities.zoneId)))
      .limit(1);
    if (!city) throw fieldProblem('VALIDATION_FAILED', 'cityId', 'Choose a city we deliver to');

    const before = order.shippingAddress;
    const after: ShippingAddressSnapshot = {
      fullName: input.fullName,
      phoneE164: input.phone,
      countryCode: before.countryCode,
      region: city.region,
      city: city.name,
      area: input.area,
      line1: input.line1,
      landmark: input.landmark || null,
      postalCode: input.postalCode || null,
    };
    await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(orders)
        .set({
          shippingAddress: after,
          cityId: city.id,
          customerName: input.fullName,
          phoneE164: input.phone,
          version: sql`${orders.version} + 1`,
        })
        .where(and(eq(orders.id, order.id), eq(orders.version, input.expectedVersion)))
        .returning({ id: orders.id });
      if (!updated) throw stale();
      await tx.insert(orderEvents).values({
        orderId: order.id,
        type: 'address_changed',
        actorType: 'admin',
        actorId: admin.adminId,
        actorDisplay: admin.name,
        internalNote: input.note || null,
        // The timeline is staff-only, so the old and new address can be shown side by side.
        metadata: { before, after, cityChanged: before.city !== after.city },
        requestId: request.id,
      });
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: 'order.address_change',
          entityType: 'order',
          entityId: order.id,
          // Contact details stay out of the audit log.
          changes: { orderNumber: order.orderNumber, cityChanged: before.city !== after.city },
          request,
        },
        tx,
      );
    });
    return this.get(order.orderNumber, admin);
  }

  /** Fix a mistyped courier or tracking number after shipping. */
  async updateCourier(
    orderNumber: string,
    input: CourierUpdate,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminOrder> {
    const order = await this.byNumber(orderNumber);
    if (!order.courierName) {
      throw new AppError('CONFLICT', 'Add the courier when you mark the order as shipped.');
    }
    await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(orders)
        .set({
          courierName: input.courierName,
          trackingNumber: input.trackingNumber,
          version: sql`${orders.version} + 1`,
        })
        .where(and(eq(orders.id, order.id), eq(orders.version, input.expectedVersion)))
        .returning({ id: orders.id });
      if (!updated) throw stale();
      await tx.insert(orderEvents).values({
        orderId: order.id,
        type: 'note_added',
        actorType: 'admin',
        actorId: admin.adminId,
        actorDisplay: admin.name,
        internalNote: `Courier details updated: ${input.courierName}, ${input.trackingNumber}`,
        metadata: {
          before: { courierName: order.courierName, trackingNumber: order.trackingNumber },
          after: input,
        },
        requestId: request.id,
      });
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: 'order.courier_change',
          entityType: 'order',
          entityId: order.id,
          changes: { orderNumber: order.orderNumber, ...input },
          request,
        },
        tx,
      );
    });
    return this.get(order.orderNumber, admin);
  }

  /**
   * Block (or allow again) cash on delivery for the phone number this order came from — the way to
   * stop a guest who keeps refusing parcels. Numbers are stored only as keyed hashes.
   */
  async setPhoneCodBlock(
    orderNumber: string,
    input: PhoneCodBlock,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminOrder> {
    const order = await this.byNumber(orderNumber);
    const valueHash = contactHash(order.phoneE164);
    await this.db.transaction(async (tx) => {
      if (input.blocked) {
        await tx
          .insert(blockedContacts)
          .values({ type: 'phone', valueHash, reason: input.reason!, createdBy: admin.adminId })
          .onConflictDoNothing();
      } else {
        await tx
          .delete(blockedContacts)
          .where(and(eq(blockedContacts.type, 'phone'), eq(blockedContacts.valueHash, valueHash)));
      }
      await tx.insert(orderEvents).values({
        orderId: order.id,
        type: 'note_added',
        actorType: 'admin',
        actorId: admin.adminId,
        actorDisplay: admin.name,
        internalNote: input.blocked
          ? `Cash on delivery blocked for this number: ${input.reason}`
          : `Cash on delivery allowed again for this number${input.reason ? `: ${input.reason}` : ''}`,
        requestId: request.id,
      });
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: input.blocked ? 'phone.cod_block' : 'phone.cod_unblock',
          entityType: 'order',
          entityId: order.id,
          changes: { orderNumber: order.orderNumber, blocked: input.blocked },
          request,
        },
        tx,
      );
    });
    return this.get(order.orderNumber, admin);
  }

  // ── internals ────────────────────────────────────────────────────────────

  /** COD is blocked for the order's phone number, or for the account that placed it. */
  private async codBlocked(order: OrderRow): Promise<boolean> {
    const [phone] = await this.db
      .select({ id: blockedContacts.id })
      .from(blockedContacts)
      .where(
        and(
          eq(blockedContacts.type, 'phone'),
          eq(blockedContacts.valueHash, contactHash(order.phoneE164)),
        ),
      )
      .limit(1);
    if (phone) return true;
    if (!order.customerId) return false;
    const [account] = await this.db
      .select({ blockedAt: customers.codBlockedAt })
      .from(customers)
      .where(eq(customers.id, order.customerId))
      .limit(1);
    return Boolean(account?.blockedAt);
  }

  private async byNumber(orderNumber: string): Promise<OrderRow> {
    const [order] = await this.db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber.toUpperCase()))
      .limit(1);
    if (!order) throw AppError.notFound('Order not found.');
    return order;
  }

  /** Puts units back on the shelf and writes the ledger row (the inventory rule: one writer path). */
  private async restock(
    tx: DbOrTx,
    variantId: string,
    quantity: number,
    reason: 'order_cancelled' | 'return_restock',
    orderId: string,
    actor: { type: 'admin' | 'customer'; id: string },
  ): Promise<void> {
    const [after] = await tx
      .update(productVariants)
      .set({ stockOnHand: sql`${productVariants.stockOnHand} + ${quantity}` })
      .where(eq(productVariants.id, variantId))
      .returning({ stock: productVariants.stockOnHand });
    if (!after) return; // The variant was deleted; nothing to put back.
    await tx.insert(inventoryMovements).values({
      variantId,
      delta: quantity,
      reason,
      referenceType: 'order',
      referenceId: orderId,
      stockAfter: after.stock,
      actorType: actor.type,
      actorId: actor.id,
    });
  }

  /** A cancelled order gives its promo use back (PLAN §6.5). */
  private async releasePromo(tx: DbOrTx, orderId: string): Promise<void> {
    const [released] = await tx
      .update(promoRedemptions)
      .set({ releasedAt: new Date() })
      .where(and(eq(promoRedemptions.orderId, orderId), isNull(promoRedemptions.releasedAt)))
      .returning({ promoId: promoRedemptions.promoId });
    if (!released) return;
    await tx
      .update(promoCodes)
      .set({ usedCount: sql`greatest(${promoCodes.usedCount} - 1, 0)` })
      .where(eq(promoCodes.id, released.promoId));
  }

  private async returnWindowEnd(order: OrderRow): Promise<Date | null> {
    if (!order.deliveredAt) return null;
    const { returnWindowDays } = await this.settings.get('checkout.cod');
    return new Date(order.deliveredAt.getTime() + returnWindowDays * 86_400_000);
  }

  private async view(order: OrderRow, admin: AdminPrincipal): Promise<AdminOrder> {
    const [items, events, previous, returnEnd, codBlocked] = await Promise.all([
      this.db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .orderBy(asc(orderItems.createdAt)),
      this.db
        .select()
        .from(orderEvents)
        .where(eq(orderEvents.orderId, order.id))
        .orderBy(desc(orderEvents.createdAt), desc(orderEvents.id)),
      this.db
        .select({ total: count() })
        .from(orders)
        .where(
          and(
            eq(orders.phoneE164, order.phoneE164),
            ne(orders.id, order.id),
            lt(orders.placedAt, order.placedAt),
          ),
        ),
      this.returnWindowEnd(order),
      this.codBlocked(order),
    ]);

    const canChange = admin.permissions.includes('order:update_status');
    const windowOpen = returnEnd !== null && returnEnd.getTime() >= Date.now();
    const nextStatuses = canChange
      ? ORDER_TRANSITIONS[order.status].filter(
          (to) =>
            admin.permissions.includes(transitionPermission(order.status, to)) &&
            (to !== 'return_requested' || windowOpen),
        )
      : [];
    const address = order.shippingAddress;
    const zone = order.zoneSnapshot as {
      zoneName?: string;
      etaMinDays?: number;
      etaMaxDays?: number;
    };

    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      version: order.version,
      placedAt: order.placedAt.toISOString(),
      customer: {
        id: order.customerId,
        name: order.customerName,
        email: order.email,
        phoneE164: order.phoneE164,
        previousOrders: previous[0]?.total ?? 0,
        codBlocked,
      },
      address: {
        fullName: address.fullName,
        phoneE164: address.phoneE164,
        region: address.region,
        city: address.city,
        cityId: order.cityId,
        area: address.area,
        line1: address.line1,
        landmark: address.landmark,
        postalCode: address.postalCode,
      },
      customerNote: order.customerNote,
      courier:
        order.courierName && order.trackingNumber
          ? { name: order.courierName, trackingNumber: order.trackingNumber }
          : null,
      riskFlags: order.riskFlags,
      paymentStatus: order.paymentStatus,
      delivery: {
        zone: zone.zoneName ?? null,
        etaMinDays: zone.etaMinDays ?? null,
        etaMaxDays: zone.etaMaxDays ?? null,
      },
      items: items.map((item) => ({
        id: item.id,
        productId: item.productId,
        sku: item.sku,
        title: item.title,
        variantTitle: item.variantTitle,
        imageUrl: item.imageKey ? this.storage.publicUrl(MEDIA_BUCKET, item.imageKey) : null,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        compareAtMinor: item.compareAtMinor,
        lineTotalMinor: item.lineTotalMinor,
        restockDecision: item.restockDecision,
      })),
      subtotalMinor: order.subtotalMinor,
      discountMinor: order.discountMinor,
      promoCode: promoCodeOf(order.promoSnapshot),
      shippingMinor: order.shippingMinor,
      totalMinor: order.totalMinor,
      timeline: events.map((event) => ({
        id: event.id,
        type: event.type,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        actorType: event.actorType,
        actorDisplay: event.actorDisplay,
        internalNote: event.internalNote,
        customerMessage: event.customerMessage,
        metadata: event.metadata,
        createdAt: event.createdAt.toISOString(),
      })),
      nextStatuses,
      addressEditable: ADDRESS_EDITABLE.includes(order.status),
      returnWindowEndsAt:
        order.status === 'delivered' && returnEnd ? returnEnd.toISOString() : null,
    };
  }
}

function stale(): AppError {
  return new AppError(
    'STALE_VERSION',
    'Someone else updated this order a moment ago. Check the latest details and try again.',
  );
}

/** Order number, name, email or phone — phones match however they're typed (0300…, +92300…). */
function searchFilter(q: string | undefined): SQL | undefined {
  const term = q?.trim().toLowerCase();
  if (!term) return undefined;
  const escaped = term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  const conditions: SQL[] = [sql`${orders.searchText} LIKE ${`%${escaped}%`}`];
  const digits = term.replace(/\D/g, '');
  if (digits.length >= 4) {
    const national = digits.startsWith('92') ? digits.slice(2) : digits.replace(/^0/, '');
    conditions.push(sql`${orders.phoneE164} LIKE ${`%${national}%`}`);
  }
  return or(...conditions);
}
