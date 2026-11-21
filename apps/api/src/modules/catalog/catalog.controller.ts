import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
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
  ApiTags,
} from '@nestjs/swagger';
import {
  adminCategoryListSchema,
  adminCategorySchema,
  adminProductListQuerySchema,
  adminProductListSchema,
  adminProductSchema,
  categoryCreateSchema,
  categoryMoveSchema,
  categoryUpdateSchema,
  imageUploadRequestSchema,
  imageUploadTargetSchema,
  productImageCreateSchema,
  productImageOrderSchema,
  productImageSchema,
  productImageUpdateSchema,
  productInputSchema,
  productStatusChangeSchema,
  productUpdateSchema,
  type AdminCategory,
  type AdminCategoryList,
  type AdminProduct,
  type AdminProductList,
  type ImageUploadTarget,
  type ProductImage,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import type { AppRequest } from '../../common/http/app-request';
import { AdminAuth } from '../../common/security/auth.decorators';
import { CurrentAdmin } from '../../common/security/current-principal';
import type { AdminPrincipal } from '../../common/security/principal';
import { CategoriesService } from './categories.service';
import { ProductImagesService } from './product-images.service';
import { ProductsService } from './products.service';

class CategoryDto extends createZodDto(adminCategorySchema) {}
class CategoryListDto extends createZodDto(adminCategoryListSchema) {}
class CategoryCreateDto extends createZodDto(categoryCreateSchema) {}
class CategoryUpdateDto extends createZodDto(categoryUpdateSchema) {}
class CategoryMoveDto extends createZodDto(categoryMoveSchema) {}
class ProductDto extends createZodDto(adminProductSchema) {}
class ProductListDto extends createZodDto(adminProductListSchema) {}
class ProductListQueryDto extends createZodDto(adminProductListQuerySchema) {}
class ProductCreateDto extends createZodDto(productInputSchema) {}
class ProductUpdateDto extends createZodDto(productUpdateSchema) {}
class ProductStatusDto extends createZodDto(productStatusChangeSchema) {}
class ImageUploadRequestDto extends createZodDto(imageUploadRequestSchema) {}
class ImageUploadTargetDto extends createZodDto(imageUploadTargetSchema) {}
class ProductImageCreateDto extends createZodDto(productImageCreateSchema) {}
class ProductImageUpdateDto extends createZodDto(productImageUpdateSchema) {}
class ProductImageOrderDto extends createZodDto(productImageOrderSchema) {}
class ProductImageDto extends createZodDto(productImageSchema) {}

const uuid = new ParseUUIDPipe({ version: '7' });

/** The category tree (docs/PLAN.md §5.5). Reading needs product:read; changes catalog:structure. */
@ApiTags('Admin categories')
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @AdminAuth(['product:read'])
  @ApiOperation({ summary: 'All categories, depth-first, with product counts' })
  @ApiOkResponse({ type: CategoryListDto })
  async list(): Promise<AdminCategoryList> {
    return { data: await this.categories.list() };
  }

  @Post()
  @AdminAuth(['catalog:structure'])
  @ApiOperation({ summary: 'Create a category (at most three levels deep)' })
  @ApiCreatedResponse({ type: CategoryDto })
  create(
    @Body() body: CategoryCreateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminCategory> {
    return this.categories.create(body, admin, req);
  }

  @Patch(':id')
  @AdminAuth(['catalog:structure'])
  @ApiOperation({ summary: 'Edit a category; a new slug moves its URL and leaves a redirect' })
  @ApiOkResponse({ type: CategoryDto })
  update(
    @Param('id', uuid) id: string,
    @Body() body: CategoryUpdateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminCategory> {
    return this.categories.update(id, body, admin, req);
  }

  @Post(':id/move')
  @HttpCode(200)
  @AdminAuth(['catalog:structure'])
  @ApiOperation({ summary: 'Move a category to a new parent and/or position' })
  @ApiOkResponse({ type: CategoryDto })
  move(
    @Param('id', uuid) id: string,
    @Body() body: CategoryMoveDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminCategory> {
    return this.categories.move(id, body, admin, req);
  }

  @Delete(':id')
  @HttpCode(204)
  @AdminAuth(['catalog:structure'])
  @ApiOperation({ summary: 'Delete an empty category' })
  @ApiNoContentResponse()
  async remove(
    @Param('id', uuid) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<void> {
    await this.categories.remove(id, admin, req);
  }
}

/** Products and variants (docs/PLAN.md §5.5, §9.2). */
@ApiTags('Admin products')
@Controller('admin/products')
export class AdminProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly images: ProductImagesService,
  ) {}

  @Get()
  @AdminAuth(['product:read'])
  @ApiOperation({ summary: 'Search and filter products' })
  @ApiOkResponse({ type: ProductListDto })
  list(@Query() query: ProductListQueryDto): Promise<AdminProductList> {
    return this.products.list(query);
  }

  @Get(':id')
  @AdminAuth(['product:read'])
  @ApiOperation({ summary: 'A product with its options and variants' })
  @ApiOkResponse({ type: ProductDto })
  get(@Param('id', uuid) id: string): Promise<AdminProduct> {
    return this.products.get(id);
  }

  @Post()
  @AdminAuth(['product:write'])
  @ApiOperation({ summary: 'Create a product (always starts as a draft)' })
  @ApiCreatedResponse({ type: ProductDto })
  create(
    @Body() body: ProductCreateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminProduct> {
    return this.products.create(body, admin, req);
  }

  @Patch(':id')
  @AdminAuth(['product:write'])
  @ApiOperation({ summary: 'Save the whole product; 409 when someone else saved first' })
  @ApiOkResponse({ type: ProductDto })
  update(
    @Param('id', uuid) id: string,
    @Body() body: ProductUpdateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminProduct> {
    return this.products.update(id, body.expectedVersion, body.product, admin, req);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @AdminAuth(['product:publish'])
  @ApiOperation({ summary: 'Show the product in the store' })
  @ApiOkResponse({ type: ProductDto })
  publish(
    @Param('id', uuid) id: string,
    @Body() body: ProductStatusDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminProduct> {
    return this.products.changeStatus(id, 'publish', body.expectedVersion, admin, req);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @AdminAuth(['product:publish'])
  @ApiOperation({ summary: 'Hide the product from the store and from active lists' })
  @ApiOkResponse({ type: ProductDto })
  archive(
    @Param('id', uuid) id: string,
    @Body() body: ProductStatusDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminProduct> {
    return this.products.changeStatus(id, 'archive', body.expectedVersion, admin, req);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @AdminAuth(['product:publish'])
  @ApiOperation({ summary: 'Bring an archived product back as a draft' })
  @ApiOkResponse({ type: ProductDto })
  restore(
    @Param('id', uuid) id: string,
    @Body() body: ProductStatusDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<AdminProduct> {
    return this.products.changeStatus(id, 'restore', body.expectedVersion, admin, req);
  }

  @Post(':id/images/uploads')
  @HttpCode(200)
  @AdminAuth(['product:write'])
  @ApiOperation({ summary: 'A short-lived URL to upload one photo directly to storage' })
  @ApiOkResponse({ type: ImageUploadTargetDto })
  createUpload(
    @Param('id', uuid) id: string,
    @Body() body: ImageUploadRequestDto,
  ): Promise<ImageUploadTarget> {
    return this.images.createUpload(id, body);
  }

  @Post(':id/images')
  @AdminAuth(['product:write'])
  @ApiOperation({
    summary: 'Check an uploaded photo, strip its metadata and add it to the product',
  })
  @ApiCreatedResponse({ type: ProductImageDto })
  addImage(
    @Param('id', uuid) id: string,
    @Body() body: ProductImageCreateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<ProductImage> {
    return this.images.add(id, body.uploadToken, body.altText, admin, req);
  }

  @Put(':id/images/order')
  @AdminAuth(['product:write'])
  @ApiOperation({ summary: 'Set the photo order; the first is the main photo' })
  @ApiOkResponse({ type: ProductImageDto, isArray: true })
  reorderImages(
    @Param('id', uuid) id: string,
    @Body() body: ProductImageOrderDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<ProductImage[]> {
    return this.images.reorder(id, body.imageIds, admin, req);
  }

  @Patch(':id/images/:imageId')
  @AdminAuth(['product:write'])
  @ApiOperation({ summary: 'Change a photo’s description (alt text)' })
  @ApiOkResponse({ type: ProductImageDto })
  updateImage(
    @Param('id', uuid) id: string,
    @Param('imageId', uuid) imageId: string,
    @Body() body: ProductImageUpdateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<ProductImage> {
    return this.images.updateAlt(id, imageId, body.altText, admin, req);
  }

  @Delete(':id/images/:imageId')
  @HttpCode(204)
  @AdminAuth(['product:write'])
  @ApiOperation({ summary: 'Remove a photo' })
  @ApiNoContentResponse()
  async removeImage(
    @Param('id', uuid) id: string,
    @Param('imageId', uuid) imageId: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ): Promise<void> {
    await this.images.remove(id, imageId, admin, req);
  }
}
