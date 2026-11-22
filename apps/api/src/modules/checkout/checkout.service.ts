import { Inject, Injectable } from '@nestjs/common';
import {
  placeOrderRequestSchema,
  type CheckoutQuote,
  type CodSettings,
  type OrderStatus,
  type PlacedOrder,
  type StoreOrder,
} from '@mm/contracts';
import { formatPKR, formatPhonePK } from '@mm/utils';
import { and, asc, count, desc, eq, gte, inArray, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import { AppConfig } from '../../config/app-config';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import {
  blockedContacts,
  cartItems,
  carts,
  cities,
  countries,
  customers,
  inventoryMovements,
  orderEvents,
  orderItems,
  orders,
  productImages,
  products,
  productVariants,
  regions,
  shippingRates,
  shippingZones,
  type ShippingAddressSnapshot,
} from '../../database/schema';
import { equalHex, hmac, sha256 } from '../auth/crypto';
import { CartService, type CartOwner } from '../cart/cart.module';
import { fieldProblem, uniqueViolation } from '../catalog/catalog-errors';
import { effectivePrice, saleIsActive } from '../catalog/pricing';
import { thumbnailKey } from '../media/renditions';
import { MEDIA_BUCKET, OBJECT_STORAGE, type ObjectStorage } from '../media/storage';
import { JobRunner } from '../jobs/job-runner';
import { runAfterResponse } from '../jobs/jobs.module';
import { OrderNotifications } from '../orders/order-notifications';
import { promoCodeOf } from '../promotions/promo-engine';
import { PromotionsService, promoError } from '../promotions/promotions.service';
import { SettingsService } from '../settings/settings.module';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';

type PlaceInput = z.output<typeof placeOrderRequestSchema>;
type RequestMeta = Pick<AppRequest, 'id'>;
type OrderRow = typeof orders.$inferSelect;

/** Orders still in progress for the "open orders per phone" limit. */
const OPEN_STATUSES: OrderStatus[] = [
  'pending_confirmation',
  'confirmed',
  'packed',
  'shipped',
  'delivery_failed',
];
/** Above this share of the COD limit an order is flagged for a closer look. */
const HIGH_VALUE_SHARE = 0.6;

type Delivery = {
  cityId: string;
  cityName: string;
  region: string;
  rate: {
    zoneId: string;
    zoneName: string;
    feeMinor: number;
    freeOverMinor: number | null;
    etaMinDays: number;
    etaMaxDays: number;
  } | null;
};

/** The delivery fee for a subtotal: free over the zone's threshold. */
const feeFor = (rate: NonNullable<Delivery['rate']>, subtotalMinor: number) =>
  rate.freeOverMinor !== null && subtotalMinor >= rate.freeOverMinor ? 0 : rate.feeMinor;

/**
 * Cash-on-delivery checkout (docs/PLAN.md §6.3, §7.1, §8.3). Prices, delivery and COD rules are
 * worked out here from today's data; an order is placed in one transaction that locks the stock it
 * takes, so two shoppers can never buy the last item twice, and a retried request (same
 * idempotency key) returns the order it already placed.
 */
@Injectable()
export class CheckoutService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly carts: CartService,
    private readonly revalidator: StorefrontRevalidator,
    private readonly notifications: OrderNotifications,
    private readonly jobs: JobRunner,
    private readonly promotions: PromotionsService,
  ) {}

  async quote(owner: CartOwner | null, cityId?: string): Promise<CheckoutQuote> {
    const [cod, cartId] = await Promise.all([
      this.settings.get('checkout.cod'),
      owner ? this.carts.cartId(owner) : Promise.resolve(null),
    ]);
    const cart = cartId ? await this.carts.view(cartId) : null;
    const lines = (cart?.lines ?? []).filter((line) => line.status !== 'unavailable');
    const subtotalMinor = cart?.subtotalMinor ?? 0;
    const delivery = cityId ? await this.delivery(cityId) : null;
    const feeMinor = delivery?.rate ? feeFor(delivery.rate, subtotalMinor) : null;
    const promo =
      cartId && lines.length > 0
        ? await this.promotions.forQuote(
            cartId,
            lines,
            feeMinor,
            owner && 'customerId' in owner ? owner.customerId : null,
          )
        : null;
    const discountMinor = promo?.discountMinor ?? 0;
    const totalMinor = subtotalMinor - discountMinor + (feeMinor ?? 0);

    const problems: CheckoutQuote['problems'] = [];
    if (lines.length === 0) {
      problems.push({ code: 'CART_EMPTY', message: 'Your cart is empty.' });
    }
    for (const line of lines.filter((candidate) => candidate.status === 'reduced')) {
      problems.push({
        code: 'OUT_OF_STOCK',
        message: `Only ${line.available} ${line.title} left. Update your cart to continue.`,
      });
    }
    if (delivery && !delivery.rate) {
      problems.push({
        code: 'SHIPPING_UNAVAILABLE',
        message: `We can't deliver to ${delivery.cityName} yet. Message us on WhatsApp and we'll help.`,
      });
    }
    if (totalMinor > cod.maxOrderMinor) {
      problems.push({ code: 'COD_LIMIT_EXCEEDED', message: codLimitMessage(cod) });
    }

    return {
      lines,
      itemCount: cart?.itemCount ?? 0,
      subtotalMinor,
      delivery: delivery
        ? {
            cityId: delivery.cityId,
            cityName: delivery.cityName,
            available: Boolean(delivery.rate),
            feeMinor,
            freeOverMinor: delivery.rate?.freeOverMinor ?? null,
            etaMinDays: delivery.rate?.etaMinDays ?? null,
            etaMaxDays: delivery.rate?.etaMaxDays ?? null,
          }
        : null,
      discountMinor,
      promo,
      totalMinor,
      problems,
      codMaxOrderMinor: cod.maxOrderMinor,
    };
  }

  async place(
    owner: CartOwner,
    input: PlaceInput,
    idempotencyKey: string,
    request: RequestMeta,
  ): Promise<PlacedOrder> {
    const replay = await this.existing(idempotencyKey);
    if (replay) return replay;

    const cod = await this.settings.get('checkout.cod');
    const customerId = 'customerId' in owner ? owner.customerId : null;
    const { contact, address } = input;
    await this.assertCodAllowed(cod, customerId, contact.phone, contact.email);

    const delivery = await this.delivery(address.cityId, 'address.cityId');
    if (!delivery.rate) {
      throw new AppError(
        'SHIPPING_UNAVAILABLE',
        `We can't deliver to ${delivery.cityName} yet. Message us on WhatsApp and we'll help.`,
      );
    }
    const rate = delivery.rate;

    const sendPlacedEmail = await this.notifications.enabled('pending_confirmation');
    let placed: {
      id: string;
      orderNumber: string;
      totalMinor: number;
      variantIds: string[];
      emailJob: string | null;
    };
    try {
      placed = await this.db.transaction(async (tx) => {
        const cartId = await this.carts.cartId(owner, tx);
        if (!cartId) throw new AppError('CART_EMPTY', 'Your cart is empty.');

        // Lock every variant this order takes, in id order so concurrent orders never deadlock.
        const rows = await tx
          .select({
            variantId: productVariants.id,
            quantity: cartItems.quantity,
            stock: productVariants.stockOnHand,
            sku: productVariants.sku,
            variantTitle: productVariants.title,
            variantActive: productVariants.isActive,
            priceMinor: productVariants.priceMinor,
            salePriceMinor: productVariants.salePriceMinor,
            saleStartsAt: productVariants.saleStartsAt,
            saleEndsAt: productVariants.saleEndsAt,
            productId: products.id,
            title: products.title,
            productStatus: products.status,
          })
          .from(cartItems)
          .innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
          .innerJoin(products, eq(products.id, productVariants.productId))
          .where(eq(cartItems.cartId, cartId))
          .orderBy(asc(productVariants.id))
          .for('update', { of: productVariants });
        const lines = rows.filter((row) => row.productStatus === 'active' && row.variantActive);
        if (lines.length === 0) throw new AppError('CART_EMPTY', 'Your cart is empty.');

        const short = lines.filter((line) => line.quantity > line.stock);
        if (short.length > 0) {
          throw new AppError(
            'OUT_OF_STOCK',
            short.length === 1
              ? `Only ${short[0]!.stock} ${short[0]!.title} left. Update your cart to continue.`
              : 'Some items have sold out since you added them. Update your cart to continue.',
            {
              errors: short.map((line) => ({
                path: `lines.${line.variantId}`,
                code: 'out_of_stock',
                message: `Only ${line.stock} left`,
              })),
            },
          );
        }

        const now = new Date();
        const priced = lines.map((line) => {
          const unit = effectivePrice(line, now);
          return {
            ...line,
            unit,
            compareAt: saleIsActive(line, now) ? line.priceMinor : null,
            total: unit * line.quantity,
          };
        });
        const subtotalMinor = priced.reduce((sum, line) => sum + line.total, 0);
        const shippingMinor = feeFor(rate, subtotalMinor);
        const { applied: promo, problem: promoProblem } = await this.promotions.forOrder(
          tx,
          cartId,
          priced.map((line) => ({
            productId: line.productId,
            lineTotalMinor: line.total,
            onSale: line.compareAt !== null,
          })),
          shippingMinor,
        );
        const discountMinor = promo?.discountMinor ?? 0;
        const totalMinor = subtotalMinor - discountMinor + shippingMinor;
        if (totalMinor > cod.maxOrderMinor) {
          throw new AppError('COD_LIMIT_EXCEEDED', codLimitMessage(cod));
        }
        if (totalMinor !== input.expectedTotalMinor) {
          // The code stopped applying since the shopper last saw the total: say which and why.
          if (promoProblem) throw promoError(promoProblem);
          throw new AppError(
            'PRICE_CHANGED',
            `Your total is now ${formatPKR(totalMinor)}. Please check your order and place it again.`,
          );
        }

        const riskFlags = await this.riskFlags(
          tx,
          cod,
          contact.phone,
          priced.map((line) => line.variantId),
          totalMinor,
        );
        const images = await this.images(
          tx,
          priced.map((line) => line.productId),
        );

        const [order] = await tx
          .insert(orders)
          .values({
            customerId,
            email: contact.email,
            phoneE164: contact.phone,
            customerName: contact.name,
            subtotalMinor,
            discountMinor,
            shippingMinor,
            totalMinor,
            promoCodeId: promo?.promo.id ?? null,
            promoSnapshot: promo?.snapshot ?? null,
            shippingAddress: {
              fullName: contact.name,
              phoneE164: contact.phone,
              countryCode: 'PK',
              region: delivery.region,
              city: delivery.cityName,
              area: address.area,
              line1: address.line1,
              landmark: address.landmark || null,
              postalCode: address.postalCode || null,
            } satisfies ShippingAddressSnapshot,
            cityId: delivery.cityId,
            zoneSnapshot: { ...rate },
            customerNote: input.note || null,
            riskFlags,
            idempotencyKey,
          })
          .returning({ id: orders.id, orderNumber: orders.orderNumber });
        await tx
          .update(orders)
          .set({ confirmationTokenHash: sha256(this.confirmationToken(order!.id)) })
          .where(eq(orders.id, order!.id));
        if (promo) {
          await this.promotions.redeem(tx, promo, order!.id, {
            customerId,
            phone: contact.phone,
            email: contact.email,
          });
        }

        await tx.insert(orderItems).values(
          priced.map((line) => ({
            orderId: order!.id,
            variantId: line.variantId,
            productId: line.productId,
            sku: line.sku,
            title: line.title,
            variantTitle: line.variantTitle,
            imageKey: images.get(line.productId) ?? null,
            unitPriceMinor: line.unit,
            compareAtMinor: line.compareAt,
            quantity: line.quantity,
            lineTotalMinor: line.total,
          })),
        );

        for (const line of priced) {
          const [after] = await tx
            .update(productVariants)
            .set({ stockOnHand: sql`${productVariants.stockOnHand} - ${line.quantity}` })
            .where(eq(productVariants.id, line.variantId))
            .returning({ stock: productVariants.stockOnHand });
          await tx.insert(inventoryMovements).values({
            variantId: line.variantId,
            delta: -line.quantity,
            reason: 'order_placed',
            referenceType: 'order',
            referenceId: order!.id,
            stockAfter: after!.stock,
            actorType: customerId ? 'customer' : 'system',
            actorId: customerId,
          });
        }

        const [created] = await tx
          .insert(orderEvents)
          .values({
            orderId: order!.id,
            type: 'created',
            toStatus: 'pending_confirmation',
            actorType: customerId ? 'customer' : 'system',
            actorId: customerId,
            actorDisplay: customerId ? contact.name : `${contact.name} (guest)`,
            metadata: { riskFlags, itemCount: priced.length },
            requestId: request.id,
          })
          .returning({ id: orderEvents.id });
        // The cart has become the order.
        await tx.delete(carts).where(eq(carts.id, cartId));
        // "We got your order" commits with the order, or not at all.
        const emailJob = sendPlacedEmail
          ? await this.notifications.queue(tx, {
              orderId: order!.id,
              status: 'pending_confirmation',
              eventId: created!.id,
            })
          : null;

        return {
          id: order!.id,
          orderNumber: order!.orderNumber,
          totalMinor,
          variantIds: priced.map((line) => line.variantId),
          emailJob,
        };
      });
    } catch (error) {
      // A second request with the same key raced this one: return the order it placed.
      if (uniqueViolation(error)?.includes('idempotency')) {
        const winner = await this.existing(idempotencyKey);
        if (winner) return winner;
      }
      throw error;
    }

    runAfterResponse(this.jobs, [placed.emailJob]);
    // Stock changed: product pages and "sold out" badges refresh.
    await this.revalidator.variantsChanged(placed.variantIds);
    return {
      orderNumber: placed.orderNumber,
      confirmationToken: this.confirmationToken(placed.id),
      totalMinor: placed.totalMinor,
    };
  }

  /** The thank-you page: the full order, for whoever holds the link from placing it. */
  async confirmation(orderNumber: string, token: string): Promise<StoreOrder> {
    const order = await this.byNumber(orderNumber);
    if (!order?.confirmationTokenHash || !equalHex(sha256(token), order.confirmationTokenHash)) {
      throw AppError.notFound("We couldn't find that order.");
    }
    return this.view(order, true);
  }

  /** Guest tracking by order number and phone: progress and items, never the full address. */
  async lookup(orderNumber: string, phoneE164: string): Promise<StoreOrder> {
    const order = await this.byNumber(orderNumber);
    if (!order || order.phoneE164 !== phoneE164) {
      throw AppError.notFound(
        "We couldn't find an order with that number and phone. Check both and try again.",
      );
    }
    return this.view(order, false);
  }

  // ── internals ────────────────────────────────────────────────────────────

  /** A deterministic, unguessable token per order: replays can return it without storing it. */
  private confirmationToken(orderId: string): string {
    return hmac(this.config.env.OTP_HMAC_SECRET, `order-confirmation:${orderId}`);
  }

  private async existing(idempotencyKey: string): Promise<PlacedOrder | null> {
    const [order] = await this.db
      .select({ id: orders.id, orderNumber: orders.orderNumber, totalMinor: orders.totalMinor })
      .from(orders)
      .where(eq(orders.idempotencyKey, idempotencyKey))
      .limit(1);
    return order
      ? {
          orderNumber: order.orderNumber,
          confirmationToken: this.confirmationToken(order.id),
          totalMinor: order.totalMinor,
        }
      : null;
  }

  /** Blocked numbers or emails, accounts blocked from COD, and too many orders still open. */
  private async assertCodAllowed(
    cod: CodSettings,
    customerId: string | null,
    phone: string,
    email: string,
  ): Promise<void> {
    if (!customerId && !cod.guestCheckoutEnabled) {
      throw AppError.unauthenticated('Please sign in to place your order.');
    }
    const blockedMessage =
      "We can't take cash on delivery orders for these details. Please message us on WhatsApp.";
    if (customerId) {
      const [customer] = await this.db
        .select({ codBlockedAt: customers.codBlockedAt })
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (customer?.codBlockedAt) throw new AppError('COD_BLOCKED', blockedMessage);
    }
    const [blocked] = await this.db
      .select({ id: blockedContacts.id })
      .from(blockedContacts)
      .where(
        or(
          and(eq(blockedContacts.type, 'phone'), eq(blockedContacts.valueHash, contactHash(phone))),
          and(eq(blockedContacts.type, 'email'), eq(blockedContacts.valueHash, contactHash(email))),
        ),
      )
      .limit(1);
    if (blocked) throw new AppError('COD_BLOCKED', blockedMessage);

    const [{ open }] = (await this.db
      .select({ open: count() })
      .from(orders)
      .where(and(eq(orders.phoneE164, phone), inArray(orders.status, OPEN_STATUSES)))) as [
      { open: number },
    ];
    if (open >= cod.maxOpenOrdersPerPhone) {
      throw new AppError(
        'TOO_MANY_OPEN_ORDERS',
        `This number already has ${open} orders on the way. Please wait for one to arrive, or message us on WhatsApp.`,
      );
    }
  }

  /** The city, its province and its zone's rate (null when the zone doesn't deliver yet). */
  private async delivery(cityId: string, field = 'cityId'): Promise<Delivery> {
    const [row] = await this.db
      .select({
        cityId: cities.id,
        cityName: cities.name,
        region: regions.name,
        zoneId: shippingZones.id,
        zoneName: shippingZones.name,
        feeMinor: shippingRates.feeMinor,
        freeOverMinor: shippingRates.freeOverMinor,
        etaMinDays: shippingRates.etaMinDays,
        etaMaxDays: shippingRates.etaMaxDays,
        rateActive: shippingRates.isActive,
      })
      .from(cities)
      .innerJoin(regions, eq(regions.id, cities.regionId))
      .innerJoin(countries, eq(countries.code, regions.countryCode))
      .leftJoin(shippingZones, eq(shippingZones.id, cities.zoneId))
      .leftJoin(shippingRates, eq(shippingRates.zoneId, cities.zoneId))
      .where(
        and(
          eq(cities.id, cityId),
          eq(cities.isActive, true),
          eq(regions.isActive, true),
          eq(countries.isEnabled, true),
        ),
      )
      .limit(1);
    if (!row) throw fieldProblem('VALIDATION_FAILED', field, 'Choose your city from the list.');
    return {
      cityId: row.cityId,
      cityName: row.cityName,
      region: row.region,
      rate:
        row.rateActive && row.zoneId && row.zoneName
          ? {
              zoneId: row.zoneId,
              zoneName: row.zoneName,
              feeMinor: row.feeMinor!,
              freeOverMinor: row.freeOverMinor,
              etaMinDays: row.etaMinDays!,
              etaMaxDays: row.etaMaxDays!,
            }
          : null,
    };
  }

  /** What staff should know before calling to confirm (docs/PLAN.md §6.3). */
  private async riskFlags(
    tx: DbOrTx,
    cod: CodSettings,
    phone: string,
    variantIds: string[],
    totalMinor: number,
  ): Promise<string[]> {
    const flags: string[] = [];
    const previous = await tx
      .select({ id: orders.id, placedAt: orders.placedAt, status: orders.status })
      .from(orders)
      .where(eq(orders.phoneE164, phone))
      .orderBy(desc(orders.placedAt))
      .limit(20);
    if (previous.length === 0) flags.push('first_order');
    if (previous.some((order) => order.status === 'cancelled' || order.status === 'returned')) {
      flags.push('prior_cancellations');
    }

    const since = new Date(Date.now() - cod.duplicateWindowMinutes * 60_000);
    const recent = previous.filter((order) => order.placedAt >= since).map((order) => order.id);
    if (recent.length > 0) {
      const items = await tx
        .select({ orderId: orderItems.orderId, variantId: orderItems.variantId })
        .from(orderItems)
        .where(inArray(orderItems.orderId, recent));
      const wanted = [...variantIds].sort().join(',');
      const byOrder = new Map<string, string[]>();
      for (const item of items) {
        byOrder.set(item.orderId, [...(byOrder.get(item.orderId) ?? []), item.variantId ?? '']);
      }
      if ([...byOrder.values()].some((ids) => ids.sort().join(',') === wanted)) {
        flags.push('possible_duplicate');
      }
    }
    if (totalMinor >= cod.maxOrderMinor * HIGH_VALUE_SHARE) flags.push('high_value');
    return flags;
  }

  /** Each product's main photo, smallest rendition, for the order lines. */
  private async images(tx: DbOrTx, productIds: string[]): Promise<Map<string, string>> {
    const rows = await tx
      .selectDistinctOn([productImages.productId], {
        productId: productImages.productId,
        renditions: productImages.renditions,
      })
      .from(productImages)
      .where(inArray(productImages.productId, [...new Set(productIds)]))
      .orderBy(productImages.productId, asc(productImages.position));
    const keys = new Map<string, string>();
    for (const row of rows) {
      const key = thumbnailKey(row.renditions);
      if (key) keys.set(row.productId, key);
    }
    return keys;
  }

  async byNumber(orderNumber: string): Promise<OrderRow | null> {
    const [order] = await this.db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, orderNumber.toUpperCase()))
      .limit(1);
    return order ?? null;
  }

  /** The customer-facing view of an order; the full address only for its owner or link holder. */
  async view(order: OrderRow, withAddress: boolean): Promise<StoreOrder> {
    const [items, events] = await Promise.all([
      this.db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id))
        .orderBy(asc(orderItems.createdAt)),
      this.db
        .select({ toStatus: orderEvents.toStatus, createdAt: orderEvents.createdAt })
        .from(orderEvents)
        .where(
          and(
            eq(orderEvents.orderId, order.id),
            inArray(orderEvents.type, ['created', 'status_changed']),
            gte(orderEvents.createdAt, order.placedAt),
          ),
        )
        .orderBy(asc(orderEvents.createdAt)),
    ]);
    const address = order.shippingAddress;
    const zone = order.zoneSnapshot as { etaMinDays?: number; etaMaxDays?: number };
    return {
      orderNumber: order.orderNumber,
      status: order.status,
      placedAt: order.placedAt.toISOString(),
      customerName: order.customerName,
      lines: items.map((item) => ({
        title: item.title,
        variantTitle: item.variantTitle === 'Default' ? null : item.variantTitle,
        imageUrl: item.imageKey ? this.storage.publicUrl(MEDIA_BUCKET, item.imageKey) : null,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        lineTotalMinor: item.lineTotalMinor,
      })),
      subtotalMinor: order.subtotalMinor,
      discountMinor: order.discountMinor,
      promoCode: promoCodeOf(order.promoSnapshot),
      shippingMinor: order.shippingMinor,
      totalMinor: order.totalMinor,
      delivery: {
        city: address.city,
        etaMinDays: zone.etaMinDays ?? null,
        etaMaxDays: zone.etaMaxDays ?? null,
        address: withAddress
          ? {
              fullName: address.fullName,
              phone: formatPhonePK(address.phoneE164),
              area: address.area,
              line1: address.line1,
              landmark: address.landmark,
              postalCode: address.postalCode,
              region: address.region,
            }
          : null,
      },
      timeline: events.flatMap((event) =>
        event.toStatus ? [{ status: event.toStatus, at: event.createdAt.toISOString() }] : [],
      ),
      courier:
        order.courierName && order.trackingNumber
          ? { name: order.courierName, trackingNumber: order.trackingNumber }
          : null,
    };
  }
}

/** How blocked phones and emails are stored: never in plain text. */
export function contactHash(value: string): string {
  return sha256(value.trim().toLowerCase());
}

function codLimitMessage(cod: CodSettings): string {
  return `Cash on delivery orders can be up to ${formatPKR(cod.maxOrderMinor)}. Please remove something, or message us on WhatsApp for a bigger order.`;
}
