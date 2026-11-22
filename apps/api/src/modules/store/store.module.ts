import { Controller, Get, Module, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  storeCategoryPathSchema,
  storeCategorySchema,
  storeCollectionSchema,
  storeHomeSchema,
  storeProductDetailSchema,
  storeProductListSchema,
  storeProductQuerySchema,
  storeRedirectQuerySchema,
  storeRedirectSchema,
  storeSiteSchema,
  storeSitemapSchema,
  storeSuggestionsSchema,
  storeSuggestQuerySchema,
} from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import { AppError } from '../../common/errors/app-error';
import { RateLimit } from '../../common/rate-limit/rate-limit';
import { Public } from '../../common/security/auth.decorators';
import { SettingsModule } from '../settings/settings.module';
import { StoreCatalogService } from './store-catalog.service';
import { StoreService } from './store.service';

class StoreSiteDto extends createZodDto(storeSiteSchema) {}
class StoreHomeDto extends createZodDto(storeHomeSchema) {}
class StoreProductQueryDto extends createZodDto(storeProductQuerySchema) {}
class StoreProductListDto extends createZodDto(storeProductListSchema) {}
class StoreProductDetailDto extends createZodDto(storeProductDetailSchema) {}
class StoreCategoryDto extends createZodDto(storeCategorySchema) {}
class StoreCollectionDto extends createZodDto(storeCollectionSchema) {}
class StoreSuggestQueryDto extends createZodDto(storeSuggestQuerySchema) {}
class StoreSuggestionsDto extends createZodDto(storeSuggestionsSchema) {}
class StoreRedirectQueryDto extends createZodDto(storeRedirectQuerySchema) {}
class StoreRedirectDto extends createZodDto(storeRedirectSchema) {}
class StoreSitemapDto extends createZodDto(storeSitemapSchema) {}

/**
 * Public storefront reads. The storefront caches most of them and the API tells it when to refresh
 * (StorefrontRevalidator), so they stay cheap even under heavy traffic.
 */
@ApiTags('Store')
@Controller('store')
export class StoreController {
  constructor(
    private readonly store: StoreService,
    private readonly catalog: StoreCatalogService,
  ) {}

  @Get('site')
  @Public()
  @ApiOperation({ summary: 'Menus, announcement bar and confirmed trust claims' })
  @ApiOkResponse({ type: StoreSiteDto })
  site() {
    return this.store.site();
  }

  @Get('home')
  @Public()
  @ApiOperation({ summary: 'Home page product rows: bestsellers, under Rs 999, new arrivals' })
  @ApiOkResponse({ type: StoreHomeDto })
  home() {
    return this.store.home();
  }

  @Get('products')
  @Public()
  @ApiOperation({
    summary: 'Products in a category, collection or search, with filters, sorting and counts',
  })
  @ApiOkResponse({ type: StoreProductListDto })
  products(@Query() query: StoreProductQueryDto) {
    return this.catalog.list(query);
  }

  @Get('products/:slug')
  @Public()
  @ApiOperation({ summary: 'A product page: variants, photos, trail and related products' })
  @ApiOkResponse({ type: StoreProductDetailDto })
  product(@Param('slug') slug: string) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 120) {
      throw AppError.notFound('Product not found.');
    }
    return this.catalog.product(slug);
  }

  @Get('categories/*path')
  @Public()
  @ApiOperation({ summary: 'A visible category with its trail and subcategories' })
  @ApiParam({ name: 'path', example: 'mini-world/toys-and-games' })
  @ApiOkResponse({ type: StoreCategoryDto })
  category(@Param('path') path: string | string[]) {
    const parsed = storeCategoryPathSchema.safeParse(Array.isArray(path) ? path.join('/') : path);
    if (!parsed.success) throw AppError.notFound('Category not found.');
    return this.catalog.category(parsed.data);
  }

  @Get('collections/:slug')
  @Public()
  @ApiOperation({ summary: 'A visible collection (deals and campaign pages)' })
  @ApiOkResponse({ type: StoreCollectionDto })
  collection(@Param('slug') slug: string) {
    return this.catalog.collection(slug);
  }

  @Get('search/suggest')
  @Public()
  @RateLimit({ name: 'store-suggest-ip', limit: 60, windowSeconds: 60 })
  @ApiOperation({ summary: 'Type-ahead suggestions: a few products and categories' })
  @ApiOkResponse({ type: StoreSuggestionsDto })
  suggest(@Query() query: StoreSuggestQueryDto) {
    return this.catalog.suggest(query.q);
  }

  @Get('sitemap')
  @Public()
  @ApiOperation({ summary: 'Every live product, category and collection address for the sitemap' })
  @ApiOkResponse({ type: StoreSitemapDto })
  sitemap() {
    return this.catalog.sitemap();
  }

  @Get('redirects')
  @Public()
  @ApiOperation({ summary: 'Where a renamed product, category or collection address now lives' })
  @ApiOkResponse({ type: StoreRedirectDto })
  redirect(@Query() query: StoreRedirectQueryDto) {
    return this.catalog.redirect(query.path);
  }
}

@Module({
  imports: [SettingsModule],
  controllers: [StoreController],
  providers: [StoreService, StoreCatalogService],
  exports: [StoreCatalogService],
})
export class StoreModule {}
