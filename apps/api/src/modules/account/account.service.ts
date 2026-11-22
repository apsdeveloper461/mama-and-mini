import { Inject, Injectable } from '@nestjs/common';
import {
  ADDRESSES_MAX,
  CUSTOMER_CANCELLABLE,
  WISHLIST_MAX,
  myAddressInputSchema,
  myOrderCancelSchema,
  myOrdersQuerySchema,
  myPasswordChangeSchema,
  myProfileUpdateSchema,
  pageMeta,
  type MyAddress,
  type MyAddressList,
  type MyOrder,
  type MyOrderList,
  type MyProfile,
  type MyWishlist,
  type MyWishlistIds,
} from '@mm/contracts';
import { formatPhonePK } from '@mm/utils';
import { and, asc, count, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import {
  addresses,
  cities,
  countries,
  customers,
  orderItems,
  orders,
  products,
  regions,
  wishlistItems,
} from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { CustomerSessionsService } from '../auth/customer-sessions.service';
import { hashPassword, passwordProblem, verifyPassword } from '../auth/passwords';
import { fieldProblem } from '../catalog/catalog-errors';
import { CheckoutService } from '../checkout/checkout.service';
import { MEDIA_BUCKET, OBJECT_STORAGE, type ObjectStorage } from '../media/storage';
import { OrdersService } from '../orders/orders.service';
import { StoreCatalogService } from '../store/store-catalog.service';

type OrdersQuery = z.output<typeof myOrdersQuerySchema>;
type AddressInput = z.output<typeof myAddressInputSchema>;
type ProfileUpdate = z.output<typeof myProfileUpdateSchema>;
type PasswordChange = z.output<typeof myPasswordChangeSchema>;
type CancelInput = z.output<typeof myOrderCancelSchema>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

/**
 * Everything a signed-in customer manages themselves (docs/PLAN.md §3.4, §6.1). Every query is
 * scoped to the customer from the access token, never to an id from the request.
 */
@Injectable()
export class AccountService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly checkout: CheckoutService,
    private readonly orders: OrdersService,
    private readonly catalog: StoreCatalogService,
    private readonly sessions: CustomerSessionsService,
    private readonly audit: AuditService,
  ) {}

  // ── Orders ───────────────────────────────────────────────────────────────

  async orderList(customerId: string, query: OrdersQuery): Promise<MyOrderList> {
    const mine = eq(orders.customerId, customerId);
    const [rows, total] = await Promise.all([
      this.db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          placedAt: orders.placedAt,
          totalMinor: orders.totalMinor,
        })
        .from(orders)
        .where(mine)
        .orderBy(desc(orders.placedAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      this.db.select({ total: count() }).from(orders).where(mine),
    ]);
    const items =
      rows.length === 0
        ? []
        : await this.db
            .select({
              orderId: orderItems.orderId,
              quantity: orderItems.quantity,
              imageKey: orderItems.imageKey,
            })
            .from(orderItems)
            .where(
              inArray(
                orderItems.orderId,
                rows.map((row) => row.id),
              ),
            )
            .orderBy(asc(orderItems.createdAt));
    return {
      data: rows.map((row) => {
        const lines = items.filter((item) => item.orderId === row.id);
        return {
          orderNumber: row.orderNumber,
          status: row.status,
          placedAt: row.placedAt.toISOString(),
          totalMinor: row.totalMinor,
          itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
          thumbnails: lines
            .flatMap((line) => (line.imageKey ? [line.imageKey] : []))
            .slice(0, 3)
            .map((key) => this.storage.publicUrl(MEDIA_BUCKET, key)),
        };
      }),
      meta: pageMeta(query.page, query.pageSize, total[0]?.total ?? 0),
    };
  }

  async order(customerId: string, orderNumber: string): Promise<MyOrder> {
    const order = await this.checkout.byNumber(orderNumber);
    // Someone else's order looks exactly like one that doesn't exist.
    if (!order || order.customerId !== customerId) throw AppError.notFound('Order not found.');
    const view = await this.checkout.view(order, true);
    return { ...view, canCancel: CUSTOMER_CANCELLABLE.includes(order.status) };
  }

  async cancelOrder(
    customerId: string,
    orderNumber: string,
    input: CancelInput,
    request: RequestMeta,
  ): Promise<MyOrder> {
    await this.orders.cancelByCustomer(orderNumber, customerId, input, request);
    return this.order(customerId, orderNumber);
  }

  // ── Addresses ────────────────────────────────────────────────────────────

  async addressList(customerId: string): Promise<MyAddressList> {
    const rows = await this.db
      .select({
        address: addresses,
        city: cities.name,
        region: regions.name,
        deliverable: sql<boolean>`(${cities.isActive} AND ${cities.zoneId} IS NOT NULL AND ${regions.isActive} AND ${countries.isEnabled})`,
      })
      .from(addresses)
      .innerJoin(cities, eq(cities.id, addresses.cityId))
      .innerJoin(regions, eq(regions.id, addresses.regionId))
      .innerJoin(countries, eq(countries.code, addresses.countryCode))
      .where(eq(addresses.customerId, customerId))
      .orderBy(desc(addresses.isDefault), desc(addresses.updatedAt));
    return {
      data: rows.map(({ address, city, region, deliverable }): MyAddress => ({
        id: address.id,
        label: address.label,
        fullName: address.fullName,
        phone: formatPhonePK(address.phoneE164),
        cityId: address.cityId,
        city,
        region,
        area: address.area,
        line1: address.line1,
        landmark: address.landmark,
        postalCode: address.postalCode,
        isDefault: address.isDefault,
        deliverable,
      })),
    };
  }

  async addAddress(customerId: string, input: AddressInput): Promise<MyAddressList> {
    const city = await this.deliverableCity(input.cityId);
    await this.db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ total: count() })
        .from(addresses)
        .where(eq(addresses.customerId, customerId));
      const total = existing?.total ?? 0;
      if (total >= ADDRESSES_MAX) {
        throw new AppError(
          'CONFLICT',
          `You can save up to ${ADDRESSES_MAX} addresses. Delete one to add another.`,
        );
      }
      // The first address is the default; a new default replaces the old one.
      const isDefault = input.isDefault || total === 0;
      if (isDefault) await this.clearDefault(tx, customerId);
      await tx.insert(addresses).values({
        customerId,
        ...this.columns(input, city),
        isDefault,
      });
    });
    return this.addressList(customerId);
  }

  async updateAddress(customerId: string, id: string, input: AddressInput): Promise<MyAddressList> {
    const current = await this.ownAddress(customerId, id);
    const city = await this.deliverableCity(input.cityId);
    await this.db.transaction(async (tx) => {
      if (input.isDefault && !current.isDefault) await this.clearDefault(tx, customerId);
      await tx
        .update(addresses)
        .set({ ...this.columns(input, city), isDefault: current.isDefault || input.isDefault })
        .where(and(eq(addresses.id, id), eq(addresses.customerId, customerId)));
    });
    return this.addressList(customerId);
  }

  async makeDefault(customerId: string, id: string): Promise<MyAddressList> {
    await this.ownAddress(customerId, id);
    await this.db.transaction(async (tx) => {
      await this.clearDefault(tx, customerId);
      await tx
        .update(addresses)
        .set({ isDefault: true })
        .where(and(eq(addresses.id, id), eq(addresses.customerId, customerId)));
    });
    return this.addressList(customerId);
  }

  async deleteAddress(customerId: string, id: string): Promise<MyAddressList> {
    const current = await this.ownAddress(customerId, id);
    await this.db.transaction(async (tx) => {
      await tx
        .delete(addresses)
        .where(and(eq(addresses.id, id), eq(addresses.customerId, customerId)));
      if (!current.isDefault) return;
      // Keep one default: the most recently used of the rest.
      const [next] = await tx
        .select({ id: addresses.id })
        .from(addresses)
        .where(eq(addresses.customerId, customerId))
        .orderBy(desc(addresses.updatedAt))
        .limit(1);
      if (next)
        await tx.update(addresses).set({ isDefault: true }).where(eq(addresses.id, next.id));
    });
    return this.addressList(customerId);
  }

  // ── Profile ──────────────────────────────────────────────────────────────

  async profile(customerId: string): Promise<MyProfile> {
    const customer = await this.customer(customerId);
    return {
      name: customer.name,
      email: customer.email,
      emailVerified: customer.emailVerifiedAt !== null,
      phone: customer.phoneE164 ? formatPhonePK(customer.phoneE164) : null,
      marketingOptIn: customer.marketingOptIn,
    };
  }

  async updateProfile(customerId: string, input: ProfileUpdate): Promise<MyProfile> {
    await this.db
      .update(customers)
      .set({ name: input.name, phoneE164: input.phone, marketingOptIn: input.marketingOptIn })
      .where(eq(customers.id, customerId));
    return this.profile(customerId);
  }

  /** Keeps this device signed in and signs the account out everywhere else. */
  async changePassword(
    customerId: string,
    sessionId: string,
    input: PasswordChange,
    request: RequestMeta,
  ): Promise<void> {
    const customer = await this.customer(customerId);
    if (
      !customer.passwordHash ||
      !(await verifyPassword(customer.passwordHash, input.currentPassword))
    ) {
      throw fieldProblem(
        'VALIDATION_FAILED',
        'currentPassword',
        'That is not your current password',
      );
    }
    const problem = passwordProblem(input.newPassword, customer.email);
    if (problem) throw fieldProblem('VALIDATION_FAILED', 'newPassword', problem);
    const passwordHash = await hashPassword(input.newPassword);
    await this.db.transaction(async (tx) => {
      await tx
        .update(customers)
        .set({ passwordHash, failedLoginCount: 0, lockedUntil: null })
        .where(eq(customers.id, customerId));
      await this.sessions.revokeAll(customerId, 'password_changed', tx, {
        exceptSessionId: sessionId,
      });
      await this.audit.record(
        {
          actor: { type: 'customer', id: customerId, display: customer.name },
          action: 'customer.password_change',
          entityType: 'customer',
          entityId: customerId,
          request,
        },
        tx,
      );
    });
  }

  // ── Wishlist ─────────────────────────────────────────────────────────────

  async wishlist(customerId: string): Promise<MyWishlist> {
    const rows = await this.db
      .select({ productId: wishlistItems.productId })
      .from(wishlistItems)
      .where(eq(wishlistItems.customerId, customerId))
      .orderBy(desc(wishlistItems.createdAt));
    const cards = await this.catalog.cards(rows.map((row) => row.productId));
    return { data: rows.flatMap((row) => cards.get(row.productId) ?? []) };
  }

  async wishlistIds(customerId: string): Promise<MyWishlistIds> {
    const rows = await this.db
      .select({ productId: wishlistItems.productId })
      .from(wishlistItems)
      .where(eq(wishlistItems.customerId, customerId));
    return { productIds: rows.map((row) => row.productId) };
  }

  async addToWishlist(customerId: string, productId: string): Promise<MyWishlistIds> {
    const [product] = await this.db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.id, productId), eq(products.status, 'active')))
      .limit(1);
    if (!product) throw AppError.notFound('Product not found.');
    const [existing] = await this.db
      .select({ total: count() })
      .from(wishlistItems)
      .where(eq(wishlistItems.customerId, customerId));
    if ((existing?.total ?? 0) >= WISHLIST_MAX) {
      throw new AppError('CONFLICT', `Your wishlist can hold ${WISHLIST_MAX} products.`);
    }
    await this.db.insert(wishlistItems).values({ customerId, productId }).onConflictDoNothing();
    return this.wishlistIds(customerId);
  }

  async removeFromWishlist(customerId: string, productId: string): Promise<MyWishlistIds> {
    await this.db
      .delete(wishlistItems)
      .where(and(eq(wishlistItems.customerId, customerId), eq(wishlistItems.productId, productId)));
    return this.wishlistIds(customerId);
  }

  // ── internals ────────────────────────────────────────────────────────────

  private async customer(customerId: string) {
    const [customer] = await this.db
      .select()
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1);
    if (!customer) throw AppError.unauthenticated();
    return customer;
  }

  private async ownAddress(customerId: string, id: string) {
    const [address] = await this.db
      .select()
      .from(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.customerId, customerId)))
      .limit(1);
    if (!address) throw AppError.notFound('Address not found.');
    return address;
  }

  private async deliverableCity(cityId: string) {
    const [city] = await this.db
      .select({ id: cities.id, regionId: regions.id, countryCode: regions.countryCode })
      .from(cities)
      .innerJoin(regions, eq(regions.id, cities.regionId))
      .innerJoin(countries, eq(countries.code, regions.countryCode))
      .where(
        and(
          eq(cities.id, cityId),
          eq(cities.isActive, true),
          isNotNull(cities.zoneId),
          eq(regions.isActive, true),
          eq(countries.isEnabled, true),
        ),
      )
      .limit(1);
    if (!city) throw fieldProblem('VALIDATION_FAILED', 'cityId', 'Choose a city we deliver to');
    return city;
  }

  private clearDefault(tx: DbOrTx, customerId: string) {
    return tx
      .update(addresses)
      .set({ isDefault: false })
      .where(and(eq(addresses.customerId, customerId), eq(addresses.isDefault, true)));
  }

  private columns(
    input: AddressInput,
    city: { id: string; regionId: string; countryCode: string },
  ) {
    return {
      label: input.label || null,
      fullName: input.fullName,
      phoneE164: input.phone,
      countryCode: city.countryCode,
      regionId: city.regionId,
      cityId: city.id,
      area: input.area,
      line1: input.line1,
      landmark: input.landmark || null,
      postalCode: input.postalCode || null,
    };
  }
}
