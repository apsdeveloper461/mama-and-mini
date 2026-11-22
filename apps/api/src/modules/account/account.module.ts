import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  myAddressInputSchema,
  myAddressListSchema,
  myOrderCancelSchema,
  myOrderListSchema,
  myOrderSchema,
  myOrdersQuerySchema,
  myPasswordChangeSchema,
  myProfileSchema,
  myProfileUpdateSchema,
  myWishlistIdsSchema,
  myWishlistSchema,
} from '@mm/contracts';
import { createZodDto, ZodValidationPipe } from 'nestjs-zod';
import { z } from 'zod';
import type { AppRequest } from '../../common/http/app-request';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { CustomerAuth } from '../../common/security/auth.decorators';
import { CurrentCustomer } from '../../common/security/current-principal';
import type { CustomerPrincipal } from '../../common/security/principal';
import { AuthModule } from '../auth/auth.module';
import { CheckoutModule } from '../checkout/checkout.module';
import { OrdersModule } from '../orders/orders.module';
import { StoreModule } from '../store/store.module';
import { AccountService } from './account.service';

class MyOrdersQueryDto extends createZodDto(myOrdersQuerySchema) {}
class MyOrderListDto extends createZodDto(myOrderListSchema) {}
class MyOrderDto extends createZodDto(myOrderSchema) {}
class MyOrderCancelDto extends createZodDto(myOrderCancelSchema) {}
class MyAddressInputDto extends createZodDto(myAddressInputSchema) {}
class MyAddressListDto extends createZodDto(myAddressListSchema) {}
class MyProfileDto extends createZodDto(myProfileSchema) {}
class MyProfileUpdateDto extends createZodDto(myProfileUpdateSchema) {}
class MyPasswordChangeDto extends createZodDto(myPasswordChangeSchema) {}
class MyWishlistDto extends createZodDto(myWishlistSchema) {}
class MyWishlistIdsDto extends createZodDto(myWishlistIdsSchema) {}

const uuid = new ParseUUIDPipe({ version: '7' });
const orderNumber = new ZodValidationPipe(
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^MM-\d{4,10}$/, 'Order numbers look like MM-10234'),
);

/** The signed-in customer's orders, addresses, profile and wishlist (docs/PLAN.md §3.4). */
@ApiTags('Me')
@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('orders')
  @CustomerAuth()
  @ApiOperation({ summary: 'My orders, newest first' })
  @ApiOkResponse({ type: MyOrderListDto })
  orders(@CurrentCustomer() me: CustomerPrincipal, @Query() query: MyOrdersQueryDto) {
    return this.account.orderList(me.customerId, query);
  }

  @Get('orders/:orderNumber')
  @CustomerAuth()
  @ApiOperation({ summary: 'One of my orders, with its timeline and address' })
  @ApiOkResponse({ type: MyOrderDto })
  order(@CurrentCustomer() me: CustomerPrincipal, @Param('orderNumber', orderNumber) n: string) {
    return this.account.order(me.customerId, n);
  }

  @Post('orders/:orderNumber/cancel')
  @HttpCode(200)
  @CustomerAuth()
  @RateLimit({ name: 'me-order-cancel', limit: 10, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Cancel my order before it is packed' })
  @ApiOkResponse({ type: MyOrderDto })
  cancel(
    @CurrentCustomer() me: CustomerPrincipal,
    @Param('orderNumber', orderNumber) n: string,
    @Body() body: MyOrderCancelDto,
    @Req() req: AppRequest,
  ) {
    return this.account.cancelOrder(me.customerId, n, body, req);
  }

  @Get('addresses')
  @CustomerAuth()
  @ApiOperation({ summary: 'My saved addresses, default first' })
  @ApiOkResponse({ type: MyAddressListDto })
  addresses(@CurrentCustomer() me: CustomerPrincipal) {
    return this.account.addressList(me.customerId);
  }

  @Post('addresses')
  @HttpCode(200)
  @CustomerAuth()
  @ApiOperation({ summary: 'Save an address' })
  @ApiOkResponse({ type: MyAddressListDto })
  addAddress(@CurrentCustomer() me: CustomerPrincipal, @Body() body: MyAddressInputDto) {
    return this.account.addAddress(me.customerId, body);
  }

  @Put('addresses/:id')
  @CustomerAuth()
  @ApiOperation({ summary: 'Change a saved address' })
  @ApiOkResponse({ type: MyAddressListDto })
  updateAddress(
    @CurrentCustomer() me: CustomerPrincipal,
    @Param('id', uuid) id: string,
    @Body() body: MyAddressInputDto,
  ) {
    return this.account.updateAddress(me.customerId, id, body);
  }

  @Post('addresses/:id/default')
  @HttpCode(200)
  @CustomerAuth()
  @ApiOperation({ summary: 'Use this address by default at checkout' })
  @ApiOkResponse({ type: MyAddressListDto })
  makeDefault(@CurrentCustomer() me: CustomerPrincipal, @Param('id', uuid) id: string) {
    return this.account.makeDefault(me.customerId, id);
  }

  @Delete('addresses/:id')
  @CustomerAuth()
  @ApiOperation({ summary: 'Delete a saved address' })
  @ApiOkResponse({ type: MyAddressListDto })
  deleteAddress(@CurrentCustomer() me: CustomerPrincipal, @Param('id', uuid) id: string) {
    return this.account.deleteAddress(me.customerId, id);
  }

  @Get('profile')
  @CustomerAuth()
  @ApiOperation({ summary: 'My name, email, mobile and email preferences' })
  @ApiOkResponse({ type: MyProfileDto })
  profile(@CurrentCustomer() me: CustomerPrincipal) {
    return this.account.profile(me.customerId);
  }

  @Patch('profile')
  @CustomerAuth()
  @ApiOperation({ summary: 'Change my name, mobile or email preferences' })
  @ApiOkResponse({ type: MyProfileDto })
  updateProfile(@CurrentCustomer() me: CustomerPrincipal, @Body() body: MyProfileUpdateDto) {
    return this.account.updateProfile(me.customerId, body);
  }

  @Post('password')
  @HttpCode(204)
  @CustomerAuth()
  @RateLimit({ name: 'me-password-change', limit: 5, windowSeconds: 900 })
  @ApiOperation({ summary: 'Change my password; other devices are signed out' })
  @ApiNoContentResponse()
  async changePassword(
    @CurrentCustomer() me: CustomerPrincipal,
    @Body() body: MyPasswordChangeDto,
    @Req() req: AppRequest,
  ): Promise<void> {
    await this.account.changePassword(me.customerId, me.sessionId, body, req);
  }

  @Get('wishlist')
  @CustomerAuth()
  @ApiOperation({ summary: 'My wishlist as product cards, newest first' })
  @ApiOkResponse({ type: MyWishlistDto })
  wishlist(@CurrentCustomer() me: CustomerPrincipal) {
    return this.account.wishlist(me.customerId);
  }

  @Get('wishlist/ids')
  @CustomerAuth()
  @ApiOperation({ summary: 'Which products are on my wishlist (for the heart buttons)' })
  @ApiOkResponse({ type: MyWishlistIdsDto })
  wishlistIds(@CurrentCustomer() me: CustomerPrincipal) {
    return this.account.wishlistIds(me.customerId);
  }

  @Put('wishlist/:productId')
  @CustomerAuth()
  @ApiOperation({ summary: 'Add a product to my wishlist' })
  @ApiOkResponse({ type: MyWishlistIdsDto })
  addToWishlist(
    @CurrentCustomer() me: CustomerPrincipal,
    @Param('productId', uuid) productId: string,
  ) {
    return this.account.addToWishlist(me.customerId, productId);
  }

  @Delete('wishlist/:productId')
  @CustomerAuth()
  @ApiOperation({ summary: 'Remove a product from my wishlist' })
  @ApiOkResponse({ type: MyWishlistIdsDto })
  removeFromWishlist(
    @CurrentCustomer() me: CustomerPrincipal,
    @Param('productId', uuid) productId: string,
  ) {
    return this.account.removeFromWishlist(me.customerId, productId);
  }
}

@Module({
  imports: [AuthModule, CheckoutModule, OrdersModule, StoreModule],
  controllers: [AccountController],
  providers: [AccountService],
})
export class AccountModule {}
