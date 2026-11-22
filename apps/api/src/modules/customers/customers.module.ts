import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  adminCustomerListQuerySchema,
  adminCustomerListSchema,
  adminCustomerSchema,
  customerCodBlockSchema,
  customerNoteSchema,
  customerStatusChangeSchema,
  type AdminCustomer,
  type AdminCustomerList,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import type { AppRequest } from '../../common/http/app-request';
import { AdminAuth } from '../../common/security/auth.decorators';
import { CurrentAdmin } from '../../common/security/current-principal';
import type { AdminPrincipal } from '../../common/security/principal';
import { AuthModule } from '../auth/auth.module';
import { CustomersService } from './customers.service';

class AdminCustomerListQueryDto extends createZodDto(adminCustomerListQuerySchema) {}
class AdminCustomerListDto extends createZodDto(adminCustomerListSchema) {}
class AdminCustomerDto extends createZodDto(adminCustomerSchema) {}
class CustomerStatusChangeDto extends createZodDto(customerStatusChangeSchema) {}
class CustomerCodBlockDto extends createZodDto(customerCodBlockSchema) {}
class CustomerNoteDto extends createZodDto(customerNoteSchema) {}

const uuid = new ParseUUIDPipe({ version: '7' });

/** Customer accounts for staff (docs/PLAN.md §5.5 "Customers"). */
@ApiTags('Admin customers')
@Controller('admin/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @AdminAuth(['customer:read'])
  @ApiOperation({ summary: 'Customer accounts, newest first, with order totals' })
  @ApiOkResponse({ type: AdminCustomerListDto })
  list(
    @Query() query: AdminCustomerListQueryDto,
    @CurrentAdmin() admin: AdminPrincipal,
  ): Promise<AdminCustomerList> {
    return this.customers.list(query, admin);
  }

  @Get(':id')
  @AdminAuth(['customer:read'])
  @ApiOperation({ summary: 'One customer with orders, delivery record, notes and sessions' })
  @ApiOkResponse({ type: AdminCustomerDto })
  get(
    @Param('id', uuid) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
  ): Promise<AdminCustomer> {
    return this.customers.get(id, admin);
  }

  @Post(':id/notes')
  @HttpCode(200)
  @AdminAuth(['customer:read'])
  @ApiOperation({ summary: 'Add a staff note (customers never see these)' })
  @ApiOkResponse({ type: AdminCustomerDto })
  addNote(
    @Param('id', uuid) id: string,
    @Body() body: CustomerNoteDto,
    @CurrentAdmin() admin: AdminPrincipal,
  ): Promise<AdminCustomer> {
    return this.customers.addNote(id, body.note, admin);
  }

  @Post(':id/status')
  @HttpCode(200)
  @AdminAuth(['customer:manage'])
  @ApiOperation({ summary: 'Turn the account off (signs it out everywhere) or back on' })
  @ApiOkResponse({ type: AdminCustomerDto })
  setStatus(
    @Param('id', uuid) id: string,
    @Body() body: CustomerStatusChangeDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminCustomer> {
    return this.customers.setStatus(id, body, admin, req);
  }

  @Post(':id/cod-block')
  @HttpCode(200)
  @AdminAuth(['customer:manage'])
  @ApiOperation({ summary: 'Block or allow cash on delivery for this account' })
  @ApiOkResponse({ type: AdminCustomerDto })
  setCodBlock(
    @Param('id', uuid) id: string,
    @Body() body: CustomerCodBlockDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminCustomer> {
    return this.customers.setCodBlock(id, body, admin, req);
  }

  @Post(':id/sign-out')
  @HttpCode(200)
  @AdminAuth(['customer:manage'])
  @ApiOperation({ summary: 'Sign the customer out on every device' })
  @ApiOkResponse({ type: AdminCustomerDto })
  signOut(
    @Param('id', uuid) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminCustomer> {
    return this.customers.signOutEverywhere(id, admin, req);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [CustomersController],
  providers: [CustomersService],
})
export class CustomersModule {}
