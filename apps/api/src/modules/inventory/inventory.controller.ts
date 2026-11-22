import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import {
  inventoryAdjustmentResultSchema,
  inventoryAdjustmentSchema,
  inventoryListQuerySchema,
  inventoryListSchema,
  inventoryMovementListSchema,
  inventoryMovementsQuerySchema,
  type InventoryAdjustmentResult,
  type InventoryList,
  type InventoryMovementList,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import type { AppRequest } from '../../common/http/app-request';
import { AdminAuth } from '../../common/security/auth.decorators';
import { CurrentAdmin } from '../../common/security/current-principal';
import type { AdminPrincipal } from '../../common/security/principal';
import { InventoryService } from './inventory.service';

class InventoryListQueryDto extends createZodDto(inventoryListQuerySchema) {}
class InventoryListDto extends createZodDto(inventoryListSchema) {}
class InventoryAdjustmentDto extends createZodDto(inventoryAdjustmentSchema) {}
class InventoryAdjustmentResultDto extends createZodDto(inventoryAdjustmentResultSchema) {}
class InventoryMovementsQueryDto extends createZodDto(inventoryMovementsQuerySchema) {}
class InventoryMovementListDto extends createZodDto(inventoryMovementListSchema) {}

const uuid = new ParseUUIDPipe({ version: '7' });

/** Stock levels, adjustments and the ledger (docs/PLAN.md §5.5 "Inventory", §8.3). */
@ApiTags('Admin inventory')
@Controller('admin/inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @AdminAuth(['inventory:read'])
  @ApiOperation({ summary: 'Stock per variant; lowest first by default' })
  @ApiOkResponse({ type: InventoryListDto })
  list(@Query() query: InventoryListQueryDto): Promise<InventoryList> {
    return this.inventory.list(query);
  }

  @Get('export')
  @AdminAuth(['inventory:read'])
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Every variant as CSV, for spreadsheets and stock counts' })
  @ApiProduces('text/csv')
  @ApiOkResponse({ schema: { type: 'string' } })
  export(): Promise<string> {
    return this.inventory.exportCsv();
  }

  @Post(':variantId/adjustments')
  @AdminAuth(['inventory:adjust'])
  @ApiOperation({
    summary: 'Record a restock, return, loss or count; never below zero, refused if stale',
  })
  @ApiCreatedResponse({ type: InventoryAdjustmentResultDto })
  adjust(
    @Param('variantId', uuid) variantId: string,
    @Body() body: InventoryAdjustmentDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<InventoryAdjustmentResult> {
    return this.inventory.adjust(variantId, body, admin, req);
  }

  @Get(':variantId/movements')
  @AdminAuth(['inventory:read'])
  @ApiOperation({ summary: 'The variant’s stock history, newest first' })
  @ApiOkResponse({ type: InventoryMovementListDto })
  movements(
    @Param('variantId', uuid) variantId: string,
    @Query() query: InventoryMovementsQueryDto,
  ): Promise<InventoryMovementList> {
    return this.inventory.movements(variantId, query.cursor, query.limit);
  }
}
