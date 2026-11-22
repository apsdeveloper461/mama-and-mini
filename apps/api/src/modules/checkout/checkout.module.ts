import { Body, Controller, Headers, HttpCode, Module, Post, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CART_TOKEN_HEADER,
  IDEMPOTENCY_HEADER,
  checkoutQuoteRequestSchema,
  checkoutQuoteSchema,
  orderConfirmationRequestSchema,
  orderLookupRequestSchema,
  placedOrderSchema,
  placeOrderRequestSchema,
  storeOrderSchema,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { CustomerAuth, Public } from '../../common/security/auth.decorators';
import { CurrentCustomer } from '../../common/security/current-principal';
import type { CustomerPrincipal } from '../../common/security/principal';
import { CartModule } from '../cart/cart.module';
import { OrdersModule } from '../orders/orders.module';
import { PromotionsModule } from '../promotions/promotions.module';
import { SettingsModule } from '../settings/settings.module';
import { CheckoutService } from './checkout.service';

class CheckoutQuoteRequestDto extends createZodDto(checkoutQuoteRequestSchema) {}
class CheckoutQuoteDto extends createZodDto(checkoutQuoteSchema) {}
class PlaceOrderRequestDto extends createZodDto(placeOrderRequestSchema) {}
class PlacedOrderDto extends createZodDto(placedOrderSchema) {}
class OrderConfirmationRequestDto extends createZodDto(orderConfirmationRequestSchema) {}
class OrderLookupRequestDto extends createZodDto(orderLookupRequestSchema) {}
class StoreOrderDto extends createZodDto(storeOrderSchema) {}

const QUOTE_LIMIT = { name: 'checkout-quote-ip', limit: 60, windowSeconds: 60 };
/** docs/PLAN.md §10.5: five orders per ten minutes from one connection. */
const PLACE_LIMIT = { name: 'order-place-ip', limit: 5, windowSeconds: 600 };

const cartToken = (value: string | undefined): string | null =>
  value && value.length >= 20 && value.length <= 200 ? value : null;

/** A retry of the same checkout attempt carries the same key (the storefront makes one per form). */
function idempotencyKey(value: string | undefined): string {
  if (!value || !/^[A-Za-z0-9_-]{16,100}$/.test(value)) {
    throw new AppError('VALIDATION_FAILED', 'Missing or invalid Idempotency-Key header.');
  }
  return value;
}

/** Lookups per order number per hour, whoever asks (guards against guessing phone numbers). */
const byOrderNumber = (req: AppRequest): string | null => {
  const number = (req.body as { orderNumber?: unknown } | undefined)?.orderNumber;
  return typeof number === 'string' && number.trim() ? number.trim().toUpperCase() : null;
};

@ApiTags('Store')
@Controller('store')
export class StoreCheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post('checkout/quote')
  @HttpCode(200)
  @Public()
  @RateLimit(QUOTE_LIMIT)
  @ApiHeader({ name: CART_TOKEN_HEADER, required: false })
  @ApiOperation({ summary: "Price a guest's cart for checkout, with delivery for a city" })
  @ApiOkResponse({ type: CheckoutQuoteDto })
  quote(@Body() body: CheckoutQuoteRequestDto, @Headers(CART_TOKEN_HEADER) token?: string) {
    const valid = cartToken(token);
    return this.checkout.quote(valid ? { token: valid } : null, body.cityId);
  }

  @Post('orders')
  @Public()
  @RateLimit(PLACE_LIMIT)
  @ApiHeader({ name: CART_TOKEN_HEADER, required: true })
  @ApiHeader({ name: IDEMPOTENCY_HEADER, required: true })
  @ApiOperation({ summary: "Place a guest's cash-on-delivery order from their cart" })
  @ApiCreatedResponse({ type: PlacedOrderDto })
  place(
    @Body() body: PlaceOrderRequestDto,
    @Req() req: AppRequest,
    @Headers(CART_TOKEN_HEADER) token?: string,
    @Headers(IDEMPOTENCY_HEADER) key?: string,
  ) {
    const valid = cartToken(token);
    if (!valid) throw new AppError('CART_EMPTY', 'Your cart is empty.');
    return this.checkout.place({ token: valid }, body, idempotencyKey(key), req);
  }

  @Post('orders/confirmation')
  @HttpCode(200)
  @Public()
  @RateLimit({ name: 'order-confirmation-ip', limit: 20, windowSeconds: 60 })
  @ApiOperation({ summary: 'The order confirmation page (needs the link from placing it)' })
  @ApiOkResponse({ type: StoreOrderDto })
  confirmation(@Body() body: OrderConfirmationRequestDto) {
    return this.checkout.confirmation(body.orderNumber, body.token);
  }

  @Post('orders/lookup')
  @HttpCode(200)
  @Public()
  @RateLimit(
    { name: 'order-lookup-ip', limit: 10, windowSeconds: 60 },
    { name: 'order-lookup-number', limit: 10, windowSeconds: 3600, key: byOrderNumber },
  )
  @ApiOperation({ summary: 'Track an order by its number and the phone it was placed with' })
  @ApiOkResponse({ type: StoreOrderDto })
  lookup(@Body() body: OrderLookupRequestDto) {
    return this.checkout.lookup(body.orderNumber, body.phone);
  }
}

@ApiTags('Me')
@Controller('me')
export class MeCheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Post('checkout/quote')
  @HttpCode(200)
  @CustomerAuth()
  @RateLimit(QUOTE_LIMIT)
  @ApiOperation({ summary: 'Price my cart for checkout, with delivery for a city' })
  @ApiOkResponse({ type: CheckoutQuoteDto })
  quote(@Body() body: CheckoutQuoteRequestDto, @CurrentCustomer() customer: CustomerPrincipal) {
    return this.checkout.quote({ customerId: customer.customerId }, body.cityId);
  }

  @Post('orders')
  @CustomerAuth()
  @RateLimit(PLACE_LIMIT)
  @ApiHeader({ name: IDEMPOTENCY_HEADER, required: true })
  @ApiOperation({ summary: 'Place a cash-on-delivery order from my cart' })
  @ApiCreatedResponse({ type: PlacedOrderDto })
  place(
    @Body() body: PlaceOrderRequestDto,
    @Req() req: AppRequest,
    @CurrentCustomer() customer: CustomerPrincipal,
    @Headers(IDEMPOTENCY_HEADER) key?: string,
  ) {
    return this.checkout.place({ customerId: customer.customerId }, body, idempotencyKey(key), req);
  }
}

@Module({
  imports: [CartModule, SettingsModule, OrdersModule, PromotionsModule],
  controllers: [StoreCheckoutController, MeCheckoutController],
  providers: [CheckoutService],
  exports: [CheckoutService],
})
export class CheckoutModule {}
