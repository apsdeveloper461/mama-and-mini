import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CART_TOKEN_HEADER,
  adminPromoInputSchema,
  adminPromoListQuerySchema,
  adminPromoListSchema,
  adminPromoRedemptionsSchema,
  adminPromoSchema,
  adminPromoUpdateSchema,
  cartPromoInputSchema,
  cartPromoSchema,
  type AdminPromo,
  type AdminPromoList,
  type AdminPromoRedemptions,
  type CartPromo,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { AdminAuth, CustomerAuth, Public } from '../../common/security/auth.decorators';
import { CurrentAdmin, CurrentCustomer } from '../../common/security/current-principal';
import type { AdminPrincipal, CustomerPrincipal } from '../../common/security/principal';
import { sha256 } from '../auth/crypto';
import { CartModule } from '../cart/cart.module';
import { PromotionsService } from './promotions.service';

class AdminPromoInputDto extends createZodDto(adminPromoInputSchema) {}
class AdminPromoUpdateDto extends createZodDto(adminPromoUpdateSchema) {}
class AdminPromoDto extends createZodDto(adminPromoSchema) {}
class AdminPromoListQueryDto extends createZodDto(adminPromoListQuerySchema) {}
class AdminPromoListDto extends createZodDto(adminPromoListSchema) {}
class AdminPromoRedemptionsDto extends createZodDto(adminPromoRedemptionsSchema) {}
class CartPromoInputDto extends createZodDto(cartPromoInputSchema) {}
class CartPromoDto extends createZodDto(cartPromoSchema) {}

const uuid = new ParseUUIDPipe({ version: '7' });

const cartToken = (value: string | undefined): string | null =>
  value && value.length >= 20 && value.length <= 200 ? value : null;

/** docs/PLAN.md §10.5: 10 tries a minute per cart and 30 an hour per connection stop guessing. */
const PER_IP = { name: 'promo-apply-ip', limit: 30, windowSeconds: 3600 };
const PER_CART = {
  name: 'promo-apply-cart',
  limit: 10,
  windowSeconds: 60,
  key: (req: AppRequest) => {
    const token = cartToken(req.headers[CART_TOKEN_HEADER] as string | undefined);
    return token ? sha256(token) : null;
  },
};
const PER_ACCOUNT = {
  name: 'promo-apply-account',
  limit: 10,
  windowSeconds: 60,
  key: (req: AppRequest) => {
    const auth = req.headers.authorization;
    return typeof auth === 'string' && auth.length > 20 ? sha256(auth) : null;
  },
};

@ApiTags('Store')
@ApiHeader({ name: CART_TOKEN_HEADER, required: true, description: "The guest's cart token" })
@Controller('store/cart/promo')
export class StorePromoController {
  constructor(private readonly promotions: PromotionsService) {}

  @Put()
  @Public()
  @RateLimit(PER_CART, PER_IP)
  @ApiOperation({ summary: "Put a promo code on a guest's cart (checked against the cart now)" })
  @ApiOkResponse({ type: CartPromoDto })
  apply(
    @Body() body: CartPromoInputDto,
    @Headers(CART_TOKEN_HEADER) token?: string,
  ): Promise<CartPromo> {
    const valid = cartToken(token);
    if (!valid) throw new AppError('CART_EMPTY', 'Add something to your cart first.');
    return this.promotions.apply({ token: valid }, body.code);
  }

  @Delete()
  @Public()
  @RateLimit(PER_IP)
  @ApiOperation({ summary: "Take the promo code off a guest's cart" })
  @ApiOkResponse({ type: CartPromoDto })
  remove(@Headers(CART_TOKEN_HEADER) token?: string): Promise<CartPromo> {
    const valid = cartToken(token);
    if (!valid) return Promise.resolve({ code: null });
    return this.promotions.remove({ token: valid });
  }
}

@ApiTags('Me')
@Controller('me/cart/promo')
export class MyPromoController {
  constructor(private readonly promotions: PromotionsService) {}

  @Put()
  @CustomerAuth()
  @RateLimit(PER_ACCOUNT, PER_IP)
  @ApiOperation({ summary: 'Put a promo code on my cart (checked against the cart now)' })
  @ApiOkResponse({ type: CartPromoDto })
  apply(
    @Body() body: CartPromoInputDto,
    @CurrentCustomer() customer: CustomerPrincipal,
  ): Promise<CartPromo> {
    return this.promotions.apply({ customerId: customer.customerId }, body.code);
  }

  @Delete()
  @CustomerAuth()
  @RateLimit(PER_IP)
  @ApiOperation({ summary: 'Take the promo code off my cart' })
  @ApiOkResponse({ type: CartPromoDto })
  remove(@CurrentCustomer() customer: CustomerPrincipal): Promise<CartPromo> {
    return this.promotions.remove({ customerId: customer.customerId });
  }
}

@ApiTags('Admin promo codes')
@Controller('admin/promo-codes')
export class AdminPromoController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  @AdminAuth(['promo:read'])
  @ApiOperation({ summary: 'Promo codes, newest first, by status' })
  @ApiOkResponse({ type: AdminPromoListDto })
  list(@Query() query: AdminPromoListQueryDto): Promise<AdminPromoList> {
    return this.promotions.list(query);
  }

  @Post()
  @AdminAuth(['promo:write'])
  @ApiOperation({ summary: 'Create a promo code' })
  @ApiOkResponse({ type: AdminPromoDto })
  create(
    @Body() body: AdminPromoInputDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminPromo> {
    return this.promotions.create(body, admin, req);
  }

  @Get(':id')
  @AdminAuth(['promo:read'])
  @ApiOperation({ summary: 'One promo code' })
  @ApiOkResponse({ type: AdminPromoDto })
  get(@Param('id', uuid) id: string): Promise<AdminPromo> {
    return this.promotions.get(id);
  }

  @Put(':id')
  @AdminAuth(['promo:write'])
  @ApiOperation({ summary: 'Change a promo code (turning it off is a change too)' })
  @ApiOkResponse({ type: AdminPromoDto })
  update(
    @Param('id', uuid) id: string,
    @Body() body: AdminPromoUpdateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminPromo> {
    return this.promotions.update(id, body.promo, body.version, admin, req);
  }

  @Get(':id/redemptions')
  @HttpCode(200)
  @AdminAuth(['promo:read'])
  @ApiOperation({ summary: 'The latest orders that used a promo code' })
  @ApiOkResponse({ type: AdminPromoRedemptionsDto })
  redemptions(@Param('id', uuid) id: string): Promise<AdminPromoRedemptions> {
    return this.promotions.redemptions(id);
  }
}

@Module({
  imports: [CartModule],
  controllers: [StorePromoController, MyPromoController, AdminPromoController],
  providers: [PromotionsService],
  exports: [PromotionsService],
})
export class PromotionsModule {}
