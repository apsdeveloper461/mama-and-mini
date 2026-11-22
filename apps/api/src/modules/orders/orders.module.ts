import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import {
  adminOrderListQuerySchema,
  adminOrderListSchema,
  adminOrderSchema,
  orderAddressUpdateSchema,
  orderCorrectionSchema,
  orderCourierUpdateSchema,
  orderNoteSchema,
  orderStatusChangeSchema,
  phoneCodBlockSchema,
  type AdminOrder,
  type AdminOrderList,
  storeCityListSchema,
  type StoreCityList,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { ZodValidationPipe } from 'nestjs-zod';
import type { AppRequest } from '../../common/http/app-request';
import { AdminAuth } from '../../common/security/auth.decorators';
import { CurrentAdmin } from '../../common/security/current-principal';
import type { AdminPrincipal } from '../../common/security/principal';
import { SettingsModule } from '../settings/settings.module';
import { ShippingModule, ShippingService } from '../shipping/shipping.module';
import { OrderNotifications } from './order-notifications';
import { OrdersService } from './orders.service';

export { OrderNotifications } from './order-notifications';

class AdminOrderListQueryDto extends createZodDto(adminOrderListQuerySchema) {}
class AdminOrderListDto extends createZodDto(adminOrderListSchema) {}
class AdminOrderDto extends createZodDto(adminOrderSchema) {}
class OrderStatusChangeDto extends createZodDto(orderStatusChangeSchema) {}
class OrderCorrectionDto extends createZodDto(orderCorrectionSchema) {}
class OrderNoteDto extends createZodDto(orderNoteSchema) {}
class OrderAddressUpdateDto extends createZodDto(orderAddressUpdateSchema) {}
class PhoneCodBlockDto extends createZodDto(phoneCodBlockSchema) {}
class StoreCityListDto extends createZodDto(storeCityListSchema) {}
class OrderCourierUpdateDto extends createZodDto(orderCourierUpdateSchema) {}

const orderNumber = new ZodValidationPipe(
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^MM-\d{4,10}$/, 'Order numbers look like MM-10234'),
);

/** Orders for staff (docs/PLAN.md §3.5, §5.5 "Orders", §6.4). */
@ApiTags('Admin orders')
@Controller('admin/orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly shipping: ShippingService,
  ) {}

  @Get()
  @AdminAuth(['order:read'])
  @ApiOperation({ summary: 'Orders by saved view, status or search, with queue counts' })
  @ApiOkResponse({ type: AdminOrderListDto })
  list(@Query() query: AdminOrderListQueryDto): Promise<AdminOrderList> {
    return this.orders.list(query);
  }

  @Get('export')
  @AdminAuth(['order:export'])
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Matching orders as CSV, for courier booking and reconciliation' })
  @ApiProduces('text/csv')
  @ApiOkResponse({ schema: { type: 'string' } })
  export(@Query() query: AdminOrderListQueryDto): Promise<string> {
    return this.orders.exportCsv(query);
  }

  @Get('cities')
  @AdminAuth(['order:edit'])
  @ApiOperation({ summary: 'Cities the store delivers to, for fixing an order address' })
  @ApiOkResponse({ type: StoreCityListDto })
  cities(): Promise<StoreCityList> {
    return this.shipping.cities();
  }

  @Get(':orderNumber')
  @AdminAuth(['order:read'])
  @ApiOperation({ summary: 'One order with items, address and its full timeline' })
  @ApiOkResponse({ type: AdminOrderDto })
  get(
    @Param('orderNumber', orderNumber) number: string,
    @CurrentAdmin() admin: AdminPrincipal,
  ): Promise<AdminOrder> {
    return this.orders.get(number, admin);
  }

  @Post(':orderNumber/status')
  @HttpCode(200)
  @AdminAuth(['order:update_status'])
  @ApiOperation({ summary: 'Move the order to its next status (checked against the status table)' })
  @ApiOkResponse({ type: AdminOrderDto })
  changeStatus(
    @Param('orderNumber', orderNumber) number: string,
    @Body() body: OrderStatusChangeDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminOrder> {
    return this.orders.changeStatus(number, body, admin, req);
  }

  @Post(':orderNumber/correction')
  @HttpCode(200)
  @AdminAuth(['order:correct'])
  @ApiOperation({ summary: 'Owner fix for a mistaken status; logged, no stock or email changes' })
  @ApiOkResponse({ type: AdminOrderDto })
  correct(
    @Param('orderNumber', orderNumber) number: string,
    @Body() body: OrderCorrectionDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminOrder> {
    return this.orders.correct(number, body, admin, req);
  }

  @Post(':orderNumber/notes')
  @HttpCode(200)
  @AdminAuth(['order:read'])
  @ApiOperation({ summary: 'Add an internal note to the timeline' })
  @ApiOkResponse({ type: AdminOrderDto })
  addNote(
    @Param('orderNumber', orderNumber) number: string,
    @Body() body: OrderNoteDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminOrder> {
    return this.orders.addNote(number, body.note, admin, req);
  }

  @Patch(':orderNumber/address')
  @AdminAuth(['order:edit'])
  @ApiOperation({ summary: 'Fix the delivery address before the parcel is shipped' })
  @ApiOkResponse({ type: AdminOrderDto })
  updateAddress(
    @Param('orderNumber', orderNumber) number: string,
    @Body() body: OrderAddressUpdateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminOrder> {
    return this.orders.updateAddress(number, body, admin, req);
  }

  @Post(':orderNumber/cod-block')
  @HttpCode(200)
  @AdminAuth(['customer:manage'])
  @ApiOperation({ summary: 'Block or allow cash on delivery for the phone number of this order' })
  @ApiOkResponse({ type: AdminOrderDto })
  setPhoneCodBlock(
    @Param('orderNumber', orderNumber) number: string,
    @Body() body: PhoneCodBlockDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminOrder> {
    return this.orders.setPhoneCodBlock(number, body, admin, req);
  }

  @Patch(':orderNumber/courier')
  @AdminAuth(['order:edit'])
  @ApiOperation({ summary: 'Fix the courier or tracking number after shipping' })
  @ApiOkResponse({ type: AdminOrderDto })
  updateCourier(
    @Param('orderNumber', orderNumber) number: string,
    @Body() body: OrderCourierUpdateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminOrder> {
    return this.orders.updateCourier(number, body, admin, req);
  }
}

@Module({
  imports: [SettingsModule, ShippingModule],
  controllers: [OrdersController],
  providers: [OrdersService, OrderNotifications],
  exports: [OrderNotifications, OrdersService],
})
export class OrdersModule {}
