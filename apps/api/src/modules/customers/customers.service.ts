import { Inject, Injectable } from '@nestjs/common';
import {
  adminCustomerListQuerySchema,
  pageMeta,
  type AdminCustomer,
  type AdminCustomerList,
  type AdminCustomerListItem,
  type CustomerCodBlock,
  type CustomerStatusChange,
} from '@mm/contracts';
import { formatPhonePK, maskPhonePK } from '@mm/utils';
import { and, count, desc, eq, gt, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { DATABASE, type Database } from '../../database/database.module';
import { customerNotes, customerSessions, customers, orders } from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { CustomerSessionsService } from '../auth/customer-sessions.service';

type ListQuery = z.output<typeof adminCustomerListQuerySchema>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;
type CustomerRow = typeof customers.$inferSelect;

/** Orders that belong to a customer: placed with the account, or as a guest with its phone. */
const ownsOrder = sql`(
  o.customer_id = "customers"."id"
  OR (o.customer_id IS NULL AND "customers"."phone_e164" IS NOT NULL AND o.phone_e164 = "customers"."phone_e164")
)`;
// Spelled out: inside a subquery Drizzle would leave column names unqualified.
const orderCount = sql<number>`(SELECT count(*)::int FROM orders o WHERE ${ownsOrder})`;
const spentMinor = sql<number>`(
  SELECT coalesce(sum(o.total_minor), 0)::int FROM orders o
   WHERE ${ownsOrder} AND o.status = 'delivered')`;
const lastOrderAt = sql<string | null>`(
  SELECT to_char(max(o.placed_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    FROM orders o WHERE ${ownsOrder})`;

/**
 * Customer accounts for staff (docs/PLAN.md §5.5 "Customers", §10.4): profiles, order history,
 * notes, turning an account off, blocking cash on delivery and signing out everywhere. Staff
 * without `customer:read_pii` see masked contact details.
 */
@Injectable()
export class CustomersService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly sessions: CustomerSessionsService,
  ) {}

  async list(query: ListQuery, admin: AdminPrincipal): Promise<AdminCustomerList> {
    const filters: SQL[] = [isNull(customers.anonymizedAt)];
    if (query.status) filters.push(eq(customers.status, query.status));
    if (query.codBlocked === 'true') filters.push(isNotNull(customers.codBlockedAt));
    if (query.codBlocked === 'false') filters.push(isNull(customers.codBlockedAt));
    const search = searchFilter(query.q);
    if (search) filters.push(search);
    const where = and(...filters);

    const [rows, total] = await Promise.all([
      this.db
        .select({ customer: customers, orderCount, spentMinor, lastOrderAt })
        .from(customers)
        .where(where)
        .orderBy(desc(customers.createdAt), desc(customers.id))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(customers).where(where),
    ]);
    const showContacts = admin.permissions.includes('customer:read_pii');
    return {
      data: rows.map((row) => this.item(row, showContacts)),
      meta: pageMeta(query.page, query.pageSize, total[0]?.total ?? 0),
    };
  }

  async get(id: string, admin: AdminPrincipal): Promise<AdminCustomer> {
    const [row] = await this.db
      .select({ customer: customers, orderCount, spentMinor, lastOrderAt })
      .from(customers)
      .where(and(eq(customers.id, id), isNull(customers.anonymizedAt)))
      .limit(1);
    if (!row) throw AppError.notFound('Customer not found.');
    const customer = row.customer;

    const owned = customer.phoneE164
      ? or(
          eq(orders.customerId, customer.id),
          and(isNull(orders.customerId), eq(orders.phoneE164, customer.phoneE164)),
        )
      : eq(orders.customerId, customer.id);
    const [history, outcomes, notes, sessions] = await Promise.all([
      this.db
        .select({
          orderNumber: orders.orderNumber,
          status: orders.status,
          totalMinor: orders.totalMinor,
          placedAt: orders.placedAt,
          customerId: orders.customerId,
        })
        .from(orders)
        .where(owned)
        .orderBy(desc(orders.placedAt))
        .limit(50),
      this.db
        .select({ status: orders.status, total: count() })
        .from(orders)
        .where(owned)
        .groupBy(orders.status),
      this.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.customerId, customer.id))
        .orderBy(desc(customerNotes.createdAt), desc(customerNotes.id)),
      this.db
        .select({ total: count() })
        .from(customerSessions)
        .where(
          and(
            eq(customerSessions.customerId, customer.id),
            isNull(customerSessions.revokedAt),
            gt(customerSessions.absoluteExpiresAt, new Date()),
          ),
        ),
    ]);
    const byStatus = new Map(outcomes.map((o) => [o.status, o.total]));
    const showContacts = admin.permissions.includes('customer:read_pii');

    return {
      ...this.item(row, showContacts),
      contactsVisible: showContacts,
      codBlockReason: customer.codBlockReason,
      marketingOptIn: customer.marketingOptIn,
      lastLoginAt: customer.lastLoginAt?.toISOString() ?? null,
      activeSessions: sessions[0]?.total ?? 0,
      orders: history.map((order) => ({
        orderNumber: order.orderNumber,
        status: order.status,
        totalMinor: order.totalMinor,
        placedAt: order.placedAt.toISOString(),
        asGuest: order.customerId === null,
      })),
      outcomes: {
        delivered: byStatus.get('delivered') ?? 0,
        cancelled: byStatus.get('cancelled') ?? 0,
        returned: (byStatus.get('returned') ?? 0) + (byStatus.get('refunded') ?? 0),
      },
      notes: notes.map((note) => ({
        id: note.id,
        note: note.note,
        author: note.authorDisplay,
        createdAt: note.createdAt.toISOString(),
      })),
    };
  }

  async addNote(id: string, note: string, admin: AdminPrincipal): Promise<AdminCustomer> {
    await this.load(id);
    await this.db.insert(customerNotes).values({
      customerId: id,
      note,
      adminUserId: admin.adminId,
      authorDisplay: admin.name,
    });
    return this.get(id, admin);
  }

  /** Turning an account off also signs it out everywhere; orders it placed are untouched. */
  async setStatus(
    id: string,
    input: CustomerStatusChange,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminCustomer> {
    const customer = await this.load(id);
    if (customer.status === input.status) return this.get(id, admin);
    await this.db.transaction(async (tx) => {
      await tx.update(customers).set({ status: input.status }).where(eq(customers.id, id));
      if (input.status === 'disabled') {
        await this.sessions.revokeAll(id, 'account_disabled_by_staff', tx);
      }
      await tx.insert(customerNotes).values({
        customerId: id,
        note: `${input.status === 'disabled' ? 'Account turned off' : 'Account turned back on'}: ${input.reason}`,
        adminUserId: admin.adminId,
        authorDisplay: admin.name,
      });
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: input.status === 'disabled' ? 'customer.disable' : 'customer.enable',
          entityType: 'customer',
          entityId: id,
          changes: { from: customer.status, to: input.status },
          request,
        },
        tx,
      );
    });
    return this.get(id, admin);
  }

  async setCodBlock(
    id: string,
    input: CustomerCodBlock,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminCustomer> {
    const customer = await this.load(id);
    await this.db.transaction(async (tx) => {
      await tx
        .update(customers)
        .set(
          input.blocked
            ? { codBlockedAt: customer.codBlockedAt ?? new Date(), codBlockReason: input.reason! }
            : { codBlockedAt: null, codBlockReason: null },
        )
        .where(eq(customers.id, id));
      await tx.insert(customerNotes).values({
        customerId: id,
        note: input.blocked
          ? `Cash on delivery blocked: ${input.reason}`
          : `Cash on delivery allowed again${input.reason ? `: ${input.reason}` : ''}`,
        adminUserId: admin.adminId,
        authorDisplay: admin.name,
      });
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: input.blocked ? 'customer.cod_block' : 'customer.cod_unblock',
          entityType: 'customer',
          entityId: id,
          changes: { blocked: input.blocked },
          request,
        },
        tx,
      );
    });
    return this.get(id, admin);
  }

  async signOutEverywhere(
    id: string,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminCustomer> {
    await this.load(id);
    await this.db.transaction(async (tx) => {
      await this.sessions.revokeAll(id, 'signed_out_by_staff', tx);
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: 'customer.sign_out_everywhere',
          entityType: 'customer',
          entityId: id,
          request,
        },
        tx,
      );
    });
    return this.get(id, admin);
  }

  private async load(id: string): Promise<CustomerRow> {
    const [customer] = await this.db
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), isNull(customers.anonymizedAt)))
      .limit(1);
    if (!customer) throw AppError.notFound('Customer not found.');
    return customer;
  }

  private item(
    row: {
      customer: CustomerRow;
      orderCount: number;
      spentMinor: number;
      lastOrderAt: string | null;
    },
    showContacts: boolean,
  ): AdminCustomerListItem {
    const { customer } = row;
    return {
      id: customer.id,
      name: customer.name,
      email: showContacts ? customer.email : maskEmail(customer.email),
      phone: customer.phoneE164
        ? showContacts
          ? formatPhonePK(customer.phoneE164)
          : maskPhonePK(customer.phoneE164)
        : null,
      status: customer.status,
      emailVerified: customer.emailVerifiedAt !== null,
      codBlocked: customer.codBlockedAt !== null,
      orderCount: row.orderCount,
      spentMinor: row.spentMinor,
      lastOrderAt: row.lastOrderAt,
      createdAt: customer.createdAt.toISOString(),
    };
  }
}

/** "ayesha.khan@gmail.com" → "a••••@gmail.com". */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '••••';
  return `${email[0]}••••${email.slice(at)}`;
}

/** Name or email, or phone however it is typed (0300…, +92300…, 300…). */
function searchFilter(q: string | undefined): SQL | undefined {
  const term = q?.trim().toLowerCase();
  if (!term) return undefined;
  const like = `%${term.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const conditions: SQL[] = [
    sql`lower(${customers.name}) LIKE ${like}`,
    sql`lower(${customers.email}) LIKE ${like}`,
  ];
  const digits = term.replace(/\D/g, '');
  if (digits.length >= 4) {
    const national = digits.startsWith('92') ? digits.slice(2) : digits.replace(/^0/, '');
    conditions.push(sql`${customers.phoneE164} LIKE ${`%${national}%`}`);
  }
  return or(...conditions);
}
