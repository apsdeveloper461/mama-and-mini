import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import {
  imageUploadTargetSchema,
  importCategoryMappingsSchema,
  importColumnMappingSchema,
  importCreateSchema,
  importJobListSchema,
  importJobSchema,
  importRowListSchema,
  importRowsQuerySchema,
  type ImageUploadTarget,
  type ImportJob,
  type ImportJobList,
  type ImportRowList,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import type { AppRequest } from '../../common/http/app-request';
import { AdminAuth } from '../../common/security/auth.decorators';
import { CurrentAdmin } from '../../common/security/current-principal';
import type { AdminPrincipal } from '../../common/security/principal';
import { ImportsService } from './imports.service';

class UploadTargetDto extends createZodDto(imageUploadTargetSchema) {}
class ImportCreateDto extends createZodDto(importCreateSchema) {}
class ImportJobDto extends createZodDto(importJobSchema) {}
class ImportJobListDto extends createZodDto(importJobListSchema) {}
class ImportColumnsDto extends createZodDto(importColumnMappingSchema) {}
class ImportCategoryMappingsDto extends createZodDto(importCategoryMappingsSchema) {}
class ImportRowsQueryDto extends createZodDto(importRowsQuerySchema) {}
class ImportRowListDto extends createZodDto(importRowListSchema) {}

const uuid = new ParseUUIDPipe({ version: '7' });

/** Supplier CSV imports (docs/PLAN.md §5.5). Everything here needs product:import. */
@ApiTags('Admin imports')
@Controller('admin/imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Post('uploads')
  @HttpCode(200)
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'A short-lived URL to upload one CSV file directly to storage' })
  @ApiOkResponse({ type: UploadTargetDto })
  createUpload(): Promise<ImageUploadTarget> {
    return this.imports.createUpload();
  }

  @Post()
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'Read an uploaded CSV and suggest which column is which' })
  @ApiCreatedResponse({ type: ImportJobDto })
  create(
    @Body() body: ImportCreateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<ImportJob> {
    return this.imports.create(body.uploadToken, body.fileName, admin, req);
  }

  @Get()
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'Recent imports' })
  @ApiOkResponse({ type: ImportJobListDto })
  list(): Promise<ImportJobList> {
    return this.imports.list();
  }

  @Put('category-mappings')
  @HttpCode(204)
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'Save supplier → store category choices for every import' })
  @ApiNoContentResponse()
  async saveCategoryMappings(
    @Body() body: ImportCategoryMappingsDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<void> {
    await this.imports.saveCategoryMappings(body, admin, req);
  }

  @Get(':id')
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'An import: columns, categories, check results and progress' })
  @ApiOkResponse({ type: ImportJobDto })
  get(@Param('id', uuid) id: string): Promise<ImportJob> {
    return this.imports.get(id);
  }

  @Put(':id/columns')
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'Choose which file column holds each field' })
  @ApiOkResponse({ type: ImportJobDto })
  setColumns(
    @Param('id', uuid) id: string,
    @Body() body: ImportColumnsDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<ImportJob> {
    return this.imports.setColumns(id, body.columns, admin, req);
  }

  @Post(':id/validate')
  @HttpCode(200)
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'Check every row (nothing is written to the catalog)' })
  @ApiOkResponse({ type: ImportJobDto })
  validate(
    @Param('id', uuid) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<ImportJob> {
    return this.imports.validate(id, admin, req);
  }

  @Get(':id/rows')
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'Rows with their check result' })
  @ApiOkResponse({ type: ImportRowListDto })
  rows(@Param('id', uuid) id: string, @Query() query: ImportRowsQueryDto): Promise<ImportRowList> {
    return this.imports.rows(id, query);
  }

  @Post(':id/commit')
  @HttpCode(202)
  @AdminAuth(['product:import'])
  @ApiOperation({ summary: 'Import the checked rows as draft products, in the background' })
  @ApiOkResponse({ type: ImportJobDto })
  commit(
    @Param('id', uuid) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<ImportJob> {
    return this.imports.commit(id, admin, req);
  }

  @Get(':id/errors')
  @AdminAuth(['product:import'])
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Rows with problems as CSV, with their original columns' })
  @ApiProduces('text/csv')
  @ApiOkResponse({ schema: { type: 'string' } })
  errors(@Param('id', uuid) id: string): Promise<string> {
    return this.imports.errorsCsv(id);
  }
}
