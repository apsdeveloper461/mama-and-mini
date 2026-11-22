import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CART_QUANTITY_MAX,
  CART_TOKEN_HEADER,
  cartItemInputSchema,
  cartItemUpdateSchema,
  cartMergeSchema,
  storeCartSchema,
  storeCartWithTokenSchema,
  type StoreCart,
  type StoreCartLine,
  type StoreCartWithToken,
} from '@mm/contracts';
import { and, asc, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { AppError } from '../../common/errors/app-error';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { CustomerAuth, Public } from '../../common/security/auth.decorators';
import { CurrentCustomer } from '../../common/security/current-principal';
import type { CustomerPrincipal } from '../../common/security/principal';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { cartItems, carts, productImages, products, productVariants } from '../../database/schema';
import { randomToken, sha256 } from '../auth/crypto';
import { effectivePrice, saleIsActive } from '../catalog/pricing';
import { thumbnailUrl } from '../media/renditions';
import { OBJECT_STORAGE, type ObjectStorage } from '../media/storage';

/** A cart untouched for this long is gone (a database job clears expired ones). */
const CART_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

type CartRow = typeof carts.$inferSelect;
export type CartOwner = { customerId: string } | { token: string };
type Owner = CartOwner;

/**
 * The cart (docs/PLAN.md §5.4, §9.2). Guests are identified by an opaque token (only its hash is
 * stored); customers by their account. Every read re-prices lines and checks stock, so the cart
 * never promises what can't be delivered; stock itself is only taken when an order is placed.
 */
@Injectable()
export class CartService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async get(owner: Owner): Promise<StoreCart> {
    const cart = await this.find(owner);
    if (!cart) {
      if ('token' in owner) throw AppError.notFound('This cart has expired.');
      return emptyCart();
    }
    return this.view(cart.id);
  }

  /** Adds to the cart, creating it on a guest's first add (the token is returned once). */
  async add(
    owner: Owner | { token: null },
    variantId: string,
    quantity: number,
  ): Promise<StoreCartWithToken> {
    return this.db.transaction(async (tx) => {
      let token: string | undefined;
      let cart = 'customerId' in owner || owner.token ? await this.find(owner as Owner, tx) : null;
      if (!cart) {
        token = randomToken();
        cart = await this.create(tx, token, 'customerId' in owner ? owner.customerId : null);
        if ('customerId' in owner) token = undefined; // customers never need it
      }
      const [existing] = await tx
        .select({ quantity: cartItems.quantity })
        .from(cartItems)
        .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variantId)))
        .limit(1);
      const wanted = (existing?.quantity ?? 0) + quantity;
      await this.assertBuyable(tx, variantId, wanted, existing?.quantity ?? 0);
      await tx
        .insert(cartItems)
        .values({ cartId: cart.id, variantId, quantity: wanted })
        .onConflictDoUpdate({
          target: [cartItems.cartId, cartItems.variantId],
          set: { quantity: wanted },
        });
      await this.touch(tx, cart.id);
      return { ...(await this.view(cart.id, tx)), ...(token ? { token } : {}) };
    });
  }

  async setQuantity(owner: Owner, variantId: string, quantity: number): Promise<StoreCart> {
    return this.db.transaction(async (tx) => {
      const cart = await this.requireCart(owner, tx);
      const [line] = await tx
        .select({ quantity: cartItems.quantity })
        .from(cartItems)
        .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variantId)))
        .limit(1);
      if (!line) throw AppError.notFound("That item isn't in your cart.");
      // Lowering a quantity is always allowed, even for an item that has since sold out.
      if (quantity > line.quantity)
        await this.assertBuyable(tx, variantId, quantity, line.quantity);
      await tx
        .update(cartItems)
        .set({ quantity })
        .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variantId)));
      await this.touch(tx, cart.id);
      return this.view(cart.id, tx);
    });
  }

  async remove(owner: Owner, variantId: string): Promise<StoreCart> {
    return this.db.transaction(async (tx) => {
      const cart = await this.requireCart(owner, tx);
      await tx
        .delete(cartItems)
        .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.variantId, variantId)));
      await this.touch(tx, cart.id);
      return this.view(cart.id, tx);
    });
  }

  /**
   * After a guest signs in, their guest cart joins the account's cart (quantities add up, within
   * the per-line limit) and the guest cart is removed.
   */
  async merge(customerId: string, token: string): Promise<StoreCart> {
    return this.db.transaction(async (tx) => {
      const guest = await this.find({ token }, tx);
      const mine = await this.find({ customerId }, tx);
      if (!guest || guest.customerId) {
        return mine ? this.view(mine.id, tx) : emptyCart();
      }
      if (!mine) {
        await tx
          .update(carts)
          .set({ customerId, expiresAt: expiry() })
          .where(eq(carts.id, guest.id));
        return this.view(guest.id, tx);
      }
      const items = await tx.select().from(cartItems).where(eq(cartItems.cartId, guest.id));
      for (const item of items) {
        await tx
          .insert(cartItems)
          .values({ cartId: mine.id, variantId: item.variantId, quantity: item.quantity })
          .onConflictDoUpdate({
            target: [cartItems.cartId, cartItems.variantId],
            set: {
              quantity: sql`least(${cartItems.quantity} + ${item.quantity}, ${CART_QUANTITY_MAX})`,
            },
          });
      }
      // A code the guest entered carries over unless the account cart already has one.
      if (guest.promoCode && !mine.promoCode) {
        await tx.update(carts).set({ promoCode: guest.promoCode }).where(eq(carts.id, mine.id));
      }
      await tx.delete(carts).where(eq(carts.id, guest.id));
      await this.touch(tx, mine.id);
      return this.view(mine.id, tx);
    });
  }

  // ── internals ────────────────────────────────────────────────────────────

  /** The owner's live cart id, for checkout. */
  async cartId(owner: Owner, tx: DbOrTx = this.db): Promise<string | null> {
    return (await this.find(owner, tx))?.id ?? null;
  }

  private async find(owner: Owner, tx: DbOrTx = this.db): Promise<CartRow | null> {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(
        and(
          'customerId' in owner
            ? eq(carts.customerId, owner.customerId)
            : eq(carts.tokenHash, sha256(owner.token)),
          gt(carts.expiresAt, sql`now()`),
        ),
      )
      .orderBy(desc(carts.updatedAt))
      .limit(1);
    return cart ?? null;
  }

  private async requireCart(owner: Owner, tx: DbOrTx): Promise<CartRow> {
    const cart = await this.find(owner, tx);
    if (!cart) throw AppError.notFound('This cart has expired.');
    return cart;
  }

  private async create(tx: DbOrTx, token: string, customerId: string | null): Promise<CartRow> {
    const [cart] = await tx
      .insert(carts)
      .values({ tokenHash: sha256(token), customerId, expiresAt: expiry() })
      .returning();
    return cart!;
  }

  private touch(tx: DbOrTx, cartId: string) {
    return tx
      .update(carts)
      .set({ expiresAt: expiry(), updatedAt: new Date() })
      .where(eq(carts.id, cartId));
  }

  /** Only live products, within stock and the per-line limit. */
  private async assertBuyable(
    tx: DbOrTx,
    variantId: string,
    wanted: number,
    alreadyInCart: number,
  ): Promise<void> {
    const [variant] = await tx
      .select({ stock: productVariants.stockOnHand })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(
        and(
          eq(productVariants.id, variantId),
          eq(productVariants.isActive, true),
          eq(products.status, 'active'),
        ),
      )
      .limit(1);
    if (!variant) throw AppError.notFound("That product isn't available any more.");
    if (variant.stock === 0) throw new AppError('OUT_OF_STOCK', 'Sorry, this has just sold out.');
    if (wanted > CART_QUANTITY_MAX) {
      throw new AppError(
        'VALIDATION_FAILED',
        `You can order up to ${CART_QUANTITY_MAX} of each item${
          alreadyInCart ? ` (you have ${alreadyInCart} in your cart)` : ''
        }.`,
      );
    }
    if (wanted > variant.stock) {
      throw new AppError(
        'OUT_OF_STOCK',
        `Only ${variant.stock} left${alreadyInCart ? `, and ${alreadyInCart} ${alreadyInCart === 1 ? 'is' : 'are'} already in your cart` : ''}.`,
      );
    }
  }

  /** The cart as shoppers see it: current prices, what can be bought, and why not. */
  async view(cartId: string, tx: DbOrTx = this.db): Promise<StoreCart> {
    const rows = await tx
      .select({
        variantId: cartItems.variantId,
        quantity: cartItems.quantity,
        productId: products.id,
        slug: products.slug,
        title: products.title,
        productStatus: products.status,
        variantTitle: productVariants.title,
        variantActive: productVariants.isActive,
        stock: productVariants.stockOnHand,
        priceMinor: productVariants.priceMinor,
        salePriceMinor: productVariants.salePriceMinor,
        saleStartsAt: productVariants.saleStartsAt,
        saleEndsAt: productVariants.saleEndsAt,
      })
      .from(cartItems)
      .innerJoin(productVariants, eq(productVariants.id, cartItems.variantId))
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(eq(cartItems.cartId, cartId))
      .orderBy(asc(cartItems.createdAt));
    const images = await this.thumbnails(
      rows.map((row) => row.productId),
      tx,
    );
    const now = new Date();
    const lines: StoreCartLine[] = rows.map((row) => {
      const sellable = row.productStatus === 'active' && row.variantActive;
      const available = sellable ? Math.min(row.stock, CART_QUANTITY_MAX) : 0;
      const unit = effectivePrice(row, now);
      const buying = Math.min(row.quantity, available);
      return {
        variantId: row.variantId,
        productId: row.productId,
        slug: row.slug,
        title: row.title,
        variantTitle: row.variantTitle === 'Default' ? null : row.variantTitle,
        imageUrl: images.get(row.productId) ?? null,
        unitPriceMinor: unit,
        compareAtMinor: saleIsActive(row, now) ? row.priceMinor : null,
        quantity: row.quantity,
        available,
        status: available === 0 ? 'unavailable' : row.quantity > available ? 'reduced' : 'ok',
        lineTotalMinor: unit * buying,
      };
    });
    return {
      lines,
      itemCount: lines.reduce((sum, line) => sum + Math.min(line.quantity, line.available), 0),
      subtotalMinor: lines.reduce((sum, line) => sum + line.lineTotalMinor, 0),
      hasIssues: lines.some((line) => line.status !== 'ok'),
    };
  }

  private async thumbnails(productIds: string[], tx: DbOrTx): Promise<Map<string, string>> {
    if (productIds.length === 0) return new Map();
    const rows = await tx
      .selectDistinctOn([productImages.productId], {
        productId: productImages.productId,
        renditions: productImages.renditions,
      })
      .from(productImages)
      .where(inArray(productImages.productId, [...new Set(productIds)]))
      .orderBy(productImages.productId, asc(productImages.position));
    const urls = new Map<string, string>();
    for (const row of rows) {
      const url = thumbnailUrl(this.storage, row.renditions);
      if (url) urls.set(row.productId, url);
    }
    return urls;
  }
}

const expiry = () => new Date(Date.now() + CART_LIFETIME_MS);
const emptyCart = (): StoreCart => ({
  lines: [],
  itemCount: 0,
  subtotalMinor: 0,
  hasIssues: false,
});

class CartItemInputDto extends createZodDto(cartItemInputSchema) {}
class CartItemUpdateDto extends createZodDto(cartItemUpdateSchema) {}
class CartMergeDto extends createZodDto(cartMergeSchema) {}
class StoreCartDto extends createZodDto(storeCartSchema) {}
class StoreCartWithTokenDto extends createZodDto(storeCartWithTokenSchema) {}

const CART_WRITE_LIMIT = { name: 'cart-write-ip', limit: 60, windowSeconds: 60 };
const tokenFrom = (value: string | undefined): string | null =>
  value && value.length >= 20 && value.length <= 200 ? value : null;

/** A guest's cart, found by the token the storefront keeps in an httpOnly cookie. */
@ApiTags('Store')
@ApiHeader({ name: CART_TOKEN_HEADER, required: false, description: "The guest's cart token" })
@Controller('store/cart')
export class StoreCartController {
  constructor(private readonly carts: CartService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: "A guest's cart with current prices and stock" })
  @ApiOkResponse({ type: StoreCartDto })
  get(@Headers(CART_TOKEN_HEADER) token?: string) {
    const valid = tokenFrom(token);
    if (!valid) throw AppError.notFound('This cart has expired.');
    return this.carts.get({ token: valid });
  }

  @Post('items')
  @HttpCode(200)
  @Public()
  @RateLimit(CART_WRITE_LIMIT)
  @ApiOperation({ summary: 'Add to the cart; the first add creates it and returns its token' })
  @ApiOkResponse({ type: StoreCartWithTokenDto })
  add(@Body() body: CartItemInputDto, @Headers(CART_TOKEN_HEADER) token?: string) {
    return this.carts.add({ token: tokenFrom(token) }, body.variantId, body.quantity);
  }

  @Patch('items/:variantId')
  @Public()
  @RateLimit(CART_WRITE_LIMIT)
  @ApiOperation({ summary: 'Change how many of an item' })
  @ApiOkResponse({ type: StoreCartDto })
  update(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() body: CartItemUpdateDto,
    @Headers(CART_TOKEN_HEADER) token?: string,
  ) {
    const valid = tokenFrom(token);
    if (!valid) throw AppError.notFound('This cart has expired.');
    return this.carts.setQuantity({ token: valid }, variantId, body.quantity);
  }

  @Delete('items/:variantId')
  @Public()
  @RateLimit(CART_WRITE_LIMIT)
  @ApiOperation({ summary: 'Remove an item' })
  @ApiOkResponse({ type: StoreCartDto })
  remove(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Headers(CART_TOKEN_HEADER) token?: string,
  ) {
    const valid = tokenFrom(token);
    if (!valid) throw AppError.notFound('This cart has expired.');
    return this.carts.remove({ token: valid }, variantId);
  }
}

/** A signed-in customer's cart, kept with their account across devices. */
@ApiTags('Me')
@Controller('me/cart')
export class MeCartController {
  constructor(private readonly carts: CartService) {}

  @Get()
  @CustomerAuth()
  @ApiOperation({ summary: 'My cart with current prices and stock' })
  @ApiOkResponse({ type: StoreCartDto })
  get(@CurrentCustomer() customer: CustomerPrincipal) {
    return this.carts.get({ customerId: customer.customerId });
  }

  @Post('items')
  @HttpCode(200)
  @CustomerAuth()
  @RateLimit(CART_WRITE_LIMIT)
  @ApiOperation({ summary: 'Add to my cart' })
  @ApiOkResponse({ type: StoreCartDto })
  add(@Body() body: CartItemInputDto, @CurrentCustomer() customer: CustomerPrincipal) {
    return this.carts.add({ customerId: customer.customerId }, body.variantId, body.quantity);
  }

  @Patch('items/:variantId')
  @CustomerAuth()
  @RateLimit(CART_WRITE_LIMIT)
  @ApiOperation({ summary: 'Change how many of an item in my cart' })
  @ApiOkResponse({ type: StoreCartDto })
  update(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() body: CartItemUpdateDto,
    @CurrentCustomer() customer: CustomerPrincipal,
  ) {
    return this.carts.setQuantity({ customerId: customer.customerId }, variantId, body.quantity);
  }

  @Delete('items/:variantId')
  @CustomerAuth()
  @RateLimit(CART_WRITE_LIMIT)
  @ApiOperation({ summary: 'Remove an item from my cart' })
  @ApiOkResponse({ type: StoreCartDto })
  remove(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @CurrentCustomer() customer: CustomerPrincipal,
  ) {
    return this.carts.remove({ customerId: customer.customerId }, variantId);
  }

  @Post('merge')
  @HttpCode(200)
  @CustomerAuth()
  @ApiOperation({ summary: 'Move a guest cart into my cart after signing in' })
  @ApiOkResponse({ type: StoreCartDto })
  merge(@Body() body: CartMergeDto, @CurrentCustomer() customer: CustomerPrincipal) {
    return this.carts.merge(customer.customerId, body.token);
  }
}

@Module({
  controllers: [StoreCartController, MeCartController],
  providers: [CartService],
  exports: [CartService],
})
export class CartModule {}
