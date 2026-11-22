import { Inject, Injectable } from '@nestjs/common';
import {
  adminPromoInputSchema,
  pageMeta,
  type AdminPromo,
  type AdminPromoList,
  type AdminPromoListQuery,
  type AdminPromoRedemptions,
  type CartPromo,
  type PromoStatus,
  type QuotePromo,
  type StoreCartLine,
} from '@mm/contracts';
import { and, count, desc, eq, ilike, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import type { AdminPrincipal } from '../../common/security/principal';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import {
  carts,
  categories,
  orders,
  productCategories,
  promoCodes,
  promoRedemptions,
  promoTargets,
} from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { CartService, type CartOwner } from '../cart/cart.module';
import { fieldProblem, uniqueViolation } from '../catalog/catalog-errors';
import {
  availability,
  dayPK,
  endDayPK,
  endOfDayPK,
  evaluatePromo,
  notFound,
  promoStatus,
  startOfDayPK,
  summaryOf,
  type PromoLine,
  type PromoProblem,
  type PromoRow,
  type PromoTargets,
} from './promo-engine';

type PromoInput = z.output<typeof adminPromoInputSchema>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

/** Who is ordering, for "one use per customer" and "first order only". */
export type PromoShopper = {
  customerId: string | null;
  phone: string | null;
  email: string | null;
};

/** A line as checkout knows it, before the category lookup. */
export type CheckoutPromoLine = { productId: string; lineTotalMinor: number; onSale: boolean };

/** The code an order is placed with. */
export type OrderPromo = {
  promo: PromoRow;
  discountMinor: number;
  snapshot: { code: string; type: string; value: number; summary: string };
};

const REDEMPTIONS_SHOWN = 50;

/** A promo's status in SQL, matching `promoStatus`. */
const STATUS_SQL: Record<PromoStatus, SQL> = {
  disabled: sql`NOT ${promoCodes.isActive}`,
  expired: sql`${promoCodes.isActive} AND ${promoCodes.endsAt} IS NOT NULL AND ${promoCodes.endsAt} <= now()`,
  used_up: sql`${promoCodes.isActive} AND (${promoCodes.endsAt} IS NULL OR ${promoCodes.endsAt} > now())
    AND ${promoCodes.maxUses} IS NOT NULL AND ${promoCodes.usedCount} >= ${promoCodes.maxUses}`,
  scheduled: sql`${promoCodes.isActive} AND (${promoCodes.endsAt} IS NULL OR ${promoCodes.endsAt} > now())
    AND (${promoCodes.maxUses} IS NULL OR ${promoCodes.usedCount} < ${promoCodes.maxUses})
    AND ${promoCodes.startsAt} IS NOT NULL AND ${promoCodes.startsAt} > now()`,
  active: sql`${promoCodes.isActive} AND (${promoCodes.endsAt} IS NULL OR ${promoCodes.endsAt} > now())
    AND (${promoCodes.maxUses} IS NULL OR ${promoCodes.usedCount} < ${promoCodes.maxUses})
    AND (${promoCodes.startsAt} IS NULL OR ${promoCodes.startsAt} <= now())`,
};

/**
 * Promo codes (docs/PLAN.md §6.5): staff manage them; shoppers put one on their cart; checkout
 * prices it and, when the order is placed, redeems it in the same transaction (a conditional
 * `used_count` update, so a limited code can never be used more times than allowed).
 */
@Injectable()
export class PromotionsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly carts: CartService,
    private readonly audit: AuditService,
  ) {}

  // ── Staff ────────────────────────────────────────────────────────────────

  async list(query: AdminPromoListQuery): Promise<AdminPromoList> {
    const page = Number(query.page ?? 1);
    const pageSize = Number(query.pageSize ?? 25);
    const conditions: SQL[] = [];
    if (query.status) conditions.push(STATUS_SQL[query.status]);
    if (query.q) conditions.push(ilike(promoCodes.code, `%${query.q.replace(/[%_\\]/g, '')}%`));
    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const [rows, [{ total }]] = (await Promise.all([
      this.db
        .select()
        .from(promoCodes)
        .where(where)
        .orderBy(desc(promoCodes.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      this.db.select({ total: count() }).from(promoCodes).where(where),
    ])) as [PromoRow[], [{ total: number }]];
    return { data: await this.views(rows), meta: pageMeta(page, pageSize, total) };
  }

  async get(id: string): Promise<AdminPromo> {
    const [row] = await this.db.select().from(promoCodes).where(eq(promoCodes.id, id)).limit(1);
    if (!row) throw AppError.notFound('Promo code not found.');
    return (await this.views([row]))[0]!;
  }

  async create(
    input: PromoInput,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminPromo> {
    await this.assertCategories(input);
    const id = await this.saving(input.code, () =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(promoCodes)
          .values({ ...this.columns(input), createdBy: admin.adminId })
          .returning({ id: promoCodes.id });
        await this.writeTargets(tx, row!.id, input);
        await this.record(tx, admin, request, 'promo.create', row!.id, this.auditChanges(input));
        return row!.id;
      }),
    );
    return this.get(id);
  }

  async update(
    id: string,
    input: PromoInput,
    version: number,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminPromo> {
    await this.assertCategories(input);
    await this.saving(input.code, () =>
      this.db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(promoCodes)
          .where(eq(promoCodes.id, id))
          .limit(1)
          .for('update');
        if (!current) throw AppError.notFound('Promo code not found.');
        if (current.version !== version) {
          throw new AppError(
            'STALE_VERSION',
            'Someone else saved this code while you were editing. Reload to see their changes.',
          );
        }
        const columns = this.columns(input);
        if (columns.maxUses !== null && columns.maxUses < current.usedCount) {
          throw fieldProblem(
            'VALIDATION_FAILED',
            'maxUses',
            `It has already been used ${current.usedCount} times, so the limit can't be lower than that.`,
          );
        }
        await tx
          .update(promoCodes)
          .set({ ...columns, version: current.version + 1, updatedAt: new Date() })
          .where(eq(promoCodes.id, id));
        await tx.delete(promoTargets).where(eq(promoTargets.promoId, id));
        await this.writeTargets(tx, id, input);
        await this.record(tx, admin, request, 'promo.update', id, this.auditChanges(input));
      }),
    );
    return this.get(id);
  }

  async redemptions(id: string): Promise<AdminPromoRedemptions> {
    await this.get(id);
    const rows = await this.db
      .select({
        orderNumber: orders.orderNumber,
        customerName: orders.customerName,
        discountMinor: promoRedemptions.discountMinor,
        createdAt: promoRedemptions.createdAt,
        releasedAt: promoRedemptions.releasedAt,
      })
      .from(promoRedemptions)
      .innerJoin(orders, eq(orders.id, promoRedemptions.orderId))
      .where(eq(promoRedemptions.promoId, id))
      .orderBy(desc(promoRedemptions.createdAt))
      .limit(REDEMPTIONS_SHOWN);
    return {
      data: rows.map((row) => ({
        orderNumber: row.orderNumber,
        customerName: row.customerName,
        discountMinor: row.discountMinor,
        createdAt: row.createdAt.toISOString(),
        released: row.releasedAt !== null,
      })),
    };
  }

  // ── Shoppers ─────────────────────────────────────────────────────────────

  /**
   * Puts a code on the shopper's cart after checking it against the cart as it is now. A code
   * that stops applying later (the cart shrank) stays on the cart, and checkout says why.
   */
  async apply(owner: CartOwner, rawCode: string): Promise<CartPromo> {
    const cartId = await this.carts.cartId(owner);
    if (!cartId) throw new AppError('CART_EMPTY', 'Add something to your cart first.');
    const promo = await this.byCode(rawCode);
    if (!promo) throw promoError(notFound(rawCode));
    const unavailable = availability(promo, new Date());
    if (unavailable) throw promoError(unavailable);

    const cart = await this.carts.view(cartId);
    const lines = cart.lines.filter((line) => line.status !== 'unavailable');
    const result = evaluatePromo(
      promo,
      await this.targets(promo.id),
      await this.withCategories(lines.map(fromCartLine)),
      null,
      new Date(),
    );
    if (!result.ok) throw promoError(result.problem);
    if ('customerId' in owner) {
      const problem = await this.shopperProblem(this.db, promo, {
        customerId: owner.customerId,
        phone: null,
        email: null,
      });
      if (problem) throw promoError(problem);
    }
    await this.db.update(carts).set({ promoCode: promo.code }).where(eq(carts.id, cartId));
    return { code: promo.code };
  }

  async remove(owner: CartOwner): Promise<CartPromo> {
    const cartId = await this.carts.cartId(owner);
    if (cartId) await this.db.update(carts).set({ promoCode: null }).where(eq(carts.id, cartId));
    return { code: null };
  }

  /** The cart's code on the checkout quote: what it takes off, or why it doesn't apply now. */
  async forQuote(
    cartId: string,
    lines: StoreCartLine[],
    shippingMinor: number | null,
    customerId: string | null,
  ): Promise<QuotePromo | null> {
    const code = await this.cartCode(this.db, cartId);
    if (!code) return null;
    const promo = await this.byCode(code);
    if (!promo) {
      return {
        code,
        summary: '',
        discountMinor: 0,
        freeDelivery: false,
        problem: notFound(code).message,
      };
    }
    const targets = await this.targets(promo.id);
    const summary = summaryOf(promo, targets);
    const result = evaluatePromo(
      promo,
      targets,
      await this.withCategories(lines.map(fromCartLine)),
      shippingMinor,
      new Date(),
    );
    const problem = result.ok
      ? customerId
        ? await this.shopperProblem(this.db, promo, { customerId, phone: null, email: null })
        : null
      : result.problem;
    return {
      code: promo.code,
      summary,
      discountMinor: result.ok && !problem ? result.discountMinor : 0,
      freeDelivery: promo.type === 'free_shipping',
      problem: problem?.message ?? null,
    };
  }

  /**
   * The cart's code while an order is placed. A code that doesn't apply to the cart gives no
   * discount (checkout already showed why); the returned problem lets checkout explain a changed
   * total. Checks about the shopper themselves happen in `redeem`, once the code is locked.
   */
  async forOrder(
    tx: DbOrTx,
    cartId: string,
    lines: CheckoutPromoLine[],
    shippingMinor: number,
  ): Promise<{ applied: OrderPromo | null; problem: PromoProblem | null }> {
    const code = await this.cartCode(tx, cartId);
    if (!code) return { applied: null, problem: null };
    const promo = await this.byCode(code, tx);
    if (!promo) return { applied: null, problem: notFound(code) };
    const targets = await this.targets(promo.id, tx);
    const result = evaluatePromo(
      promo,
      targets,
      await this.withCategories(lines, tx),
      shippingMinor,
      new Date(),
    );
    if (!result.ok) return { applied: null, problem: result.problem };
    return {
      applied: {
        promo,
        discountMinor: result.discountMinor,
        snapshot: {
          code: promo.code,
          type: promo.type,
          value: promo.value,
          summary: summaryOf(promo, targets),
        },
      },
      problem: null,
    };
  }

  /**
   * Uses the code for an order, inside the order's transaction. The conditional update locks the
   * code's row, so concurrent orders by the same shopper are checked one after another.
   */
  async redeem(
    tx: DbOrTx,
    applied: OrderPromo,
    orderId: string,
    shopper: PromoShopper,
  ): Promise<void> {
    const { promo } = applied;
    const [taken] = await tx
      .update(promoCodes)
      .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
      .where(
        and(
          eq(promoCodes.id, promo.id),
          or(isNull(promoCodes.maxUses), sql`${promoCodes.usedCount} < ${promoCodes.maxUses}`),
        ),
      )
      .returning({ id: promoCodes.id });
    if (!taken) {
      throw promoError({
        code: 'PROMO_USAGE_LIMIT',
        message: `${promo.code} has just been used as many times as it can be. Remove it to place your order.`,
      });
    }
    const problem = await this.shopperProblem(tx, promo, shopper, orderId);
    // Checkout couldn't know this before the phone and email were entered: say what to do.
    if (problem) {
      throw promoError({
        ...problem,
        message: `${problem.message} Remove it to place your order.`,
      });
    }
    await tx.insert(promoRedemptions).values({
      promoId: promo.id,
      orderId,
      customerKey: shopper.customerId
        ? `customer:${shopper.customerId}`
        : `phone:${shopper.phone ?? ''}`,
      discountMinor: applied.discountMinor,
    });
  }

  // ── internals ────────────────────────────────────────────────────────────

  private async byCode(code: string, tx: DbOrTx = this.db): Promise<PromoRow | null> {
    const [row] = await tx
      .select()
      .from(promoCodes)
      .where(sql`upper(${promoCodes.code}) = ${code.trim().toUpperCase()}`)
      .limit(1);
    return row ?? null;
  }

  private async cartCode(tx: DbOrTx, cartId: string): Promise<string | null> {
    const [cart] = await tx
      .select({ code: carts.promoCode })
      .from(carts)
      .where(eq(carts.id, cartId))
      .limit(1);
    return cart?.code ?? null;
  }

  /** The include/exclude category paths of one code. */
  private async targets(promoId: string, tx: DbOrTx = this.db): Promise<PromoTargets> {
    const rows = await tx
      .select({ mode: promoTargets.mode, path: categories.path })
      .from(promoTargets)
      .innerJoin(categories, eq(categories.id, promoTargets.targetId))
      .where(and(eq(promoTargets.promoId, promoId), eq(promoTargets.targetType, 'category')));
    return {
      include: rows.filter((row) => row.mode === 'include').map((row) => row.path),
      exclude: rows.filter((row) => row.mode === 'exclude').map((row) => row.path),
    };
  }

  private async withCategories(
    lines: CheckoutPromoLine[],
    tx: DbOrTx = this.db,
  ): Promise<PromoLine[]> {
    const ids = [...new Set(lines.map((line) => line.productId))];
    const rows =
      ids.length === 0
        ? []
        : await tx
            .select({ productId: productCategories.productId, path: categories.path })
            .from(productCategories)
            .innerJoin(categories, eq(categories.id, productCategories.categoryId))
            .where(inArray(productCategories.productId, ids));
    return lines.map((line) => ({
      lineTotalMinor: line.lineTotalMinor,
      onSale: line.onSale,
      categoryPaths: rows.filter((row) => row.productId === line.productId).map((row) => row.path),
    }));
  }

  /**
   * "First order only" and "N uses per customer", counted by account, phone or email so a
   * shopper can't reuse a code by checking out as a guest.
   */
  private async shopperProblem(
    tx: DbOrTx,
    promo: PromoRow,
    shopper: PromoShopper,
    excludeOrderId?: string,
  ): Promise<PromoProblem | null> {
    const same: SQL[] = [];
    if (shopper.customerId) same.push(eq(orders.customerId, shopper.customerId));
    if (shopper.phone) same.push(eq(orders.phoneE164, shopper.phone));
    if (shopper.email) same.push(sql`lower(${orders.email}) = ${shopper.email.toLowerCase()}`);
    if (same.length === 0) return null;
    const theirs = or(...same)!;
    const notThis = excludeOrderId ? ne(orders.id, excludeOrderId) : undefined;

    if (promo.firstOrderOnly) {
      const [previous] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(and(theirs, ne(orders.status, 'cancelled'), notThis))
        .limit(1);
      if (previous) {
        return {
          code: 'PROMO_NOT_ELIGIBLE',
          message: `${promo.code} is for first orders only.`,
        };
      }
    }
    const [{ used }] = (await tx
      .select({ used: count() })
      .from(promoRedemptions)
      .innerJoin(orders, eq(orders.id, promoRedemptions.orderId))
      .where(
        and(eq(promoRedemptions.promoId, promo.id), isNull(promoRedemptions.releasedAt), theirs),
      )) as [{ used: number }];
    if (used >= promo.perCustomerLimit) {
      return {
        code: 'PROMO_ALREADY_USED',
        message:
          promo.perCustomerLimit === 1
            ? `You've already used ${promo.code}.`
            : `You've already used ${promo.code} ${used} times, which is the limit.`,
      };
    }
    return null;
  }

  private columns(input: PromoInput) {
    return {
      code: input.code,
      description: input.description || null,
      type: input.type,
      value: input.type === 'free_shipping' ? 0 : input.value,
      maxDiscountMinor: input.type === 'percentage' ? input.maxDiscountMinor : null,
      minSubtotalMinor: input.minSubtotalMinor,
      startsAt: input.startsOn ? startOfDayPK(input.startsOn) : null,
      endsAt: input.endsOn ? endOfDayPK(input.endsOn) : null,
      maxUses: input.maxUses,
      perCustomerLimit: input.firstOrderOnly ? 1 : input.perCustomerLimit,
      firstOrderOnly: input.firstOrderOnly,
      excludeSaleItems: input.type === 'free_shipping' ? false : input.excludeSaleItems,
      isActive: input.isActive,
    };
  }

  private async writeTargets(tx: DbOrTx, promoId: string, input: PromoInput) {
    if (input.type === 'free_shipping') return;
    const rows = [
      ...input.includeCategoryIds.map((targetId) => ({ targetId, mode: 'include' as const })),
      ...input.excludeCategoryIds.map((targetId) => ({ targetId, mode: 'exclude' as const })),
    ];
    if (rows.length === 0) return;
    await tx
      .insert(promoTargets)
      .values(rows.map((row) => ({ ...row, promoId, targetType: 'category' as const })));
  }

  private async assertCategories(input: PromoInput) {
    const ids = [...new Set([...input.includeCategoryIds, ...input.excludeCategoryIds])];
    if (ids.length === 0) return;
    const found = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(inArray(categories.id, ids));
    if (found.length !== ids.length) {
      throw fieldProblem(
        'VALIDATION_FAILED',
        'includeCategoryIds',
        'One of those categories no longer exists. Reload and choose again.',
      );
    }
  }

  /** A taken code becomes a message on the code field. */
  private async saving<T>(code: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (uniqueViolation(error)?.includes('promo_codes_code')) {
        throw fieldProblem('CONFLICT', 'code', `There's already a code called ${code}.`);
      }
      throw error;
    }
  }

  private async views(rows: PromoRow[]): Promise<AdminPromo[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const [targetRows, given] = await Promise.all([
      this.db
        .select({
          promoId: promoTargets.promoId,
          mode: promoTargets.mode,
          targetId: promoTargets.targetId,
          path: categories.path,
        })
        .from(promoTargets)
        .innerJoin(categories, eq(categories.id, promoTargets.targetId))
        .where(inArray(promoTargets.promoId, ids)),
      this.db
        .select({
          promoId: promoRedemptions.promoId,
          total: sql<string>`coalesce(sum(${promoRedemptions.discountMinor}), 0)`,
        })
        .from(promoRedemptions)
        .where(and(inArray(promoRedemptions.promoId, ids), isNull(promoRedemptions.releasedAt)))
        .groupBy(promoRedemptions.promoId),
    ]);
    const now = new Date();
    return rows.map((row) => {
      const mine = targetRows.filter((target) => target.promoId === row.id);
      const include = mine.filter((target) => target.mode === 'include');
      const exclude = mine.filter((target) => target.mode === 'exclude');
      return {
        id: row.id,
        code: row.code,
        description: row.description ?? '',
        type: row.type,
        value: row.value,
        maxDiscountMinor: row.maxDiscountMinor,
        minSubtotalMinor: row.minSubtotalMinor,
        startsOn: row.startsAt ? dayPK(row.startsAt) : null,
        endsOn: row.endsAt ? endDayPK(row.endsAt) : null,
        maxUses: row.maxUses,
        usedCount: row.usedCount,
        perCustomerLimit: row.perCustomerLimit,
        firstOrderOnly: row.firstOrderOnly,
        excludeSaleItems: row.excludeSaleItems,
        isActive: row.isActive,
        includeCategoryIds: include.map((target) => target.targetId),
        excludeCategoryIds: exclude.map((target) => target.targetId),
        status: promoStatus(row, now),
        summary: summaryOf(row, {
          include: include.map((target) => target.path),
          exclude: exclude.map((target) => target.path),
        }),
        discountGivenMinor: Number(given.find((sum) => sum.promoId === row.id)?.total ?? 0),
        version: row.version,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  private auditChanges(input: PromoInput): Record<string, unknown> {
    return { ...input };
  }

  private record(
    tx: DbOrTx,
    admin: AdminPrincipal,
    request: RequestMeta,
    action: string,
    promoId: string,
    changes: Record<string, unknown>,
  ) {
    return this.audit.record(
      {
        actor: { type: 'admin', id: admin.adminId, display: admin.name },
        action,
        entityType: 'promo_code',
        entityId: promoId,
        changes,
        request,
      },
      tx,
    );
  }
}

const fromCartLine = (line: StoreCartLine): CheckoutPromoLine => ({
  productId: line.productId,
  lineTotalMinor: line.lineTotalMinor,
  onSale: line.compareAtMinor !== null,
});

/** A promo problem as an API error on the code field. */
export function promoError(problem: PromoProblem): AppError {
  return new AppError(problem.code, problem.message, {
    // "Not found" here is about the code, not the page: keep it a form error.
    status: 422,
    errors: [{ path: 'promoCode', code: problem.code, message: problem.message }],
  });
}
