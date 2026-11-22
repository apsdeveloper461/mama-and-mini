import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { AdminCategoriesController, AdminProductsController } from './catalog.controller';
import { CategoriesService } from './categories.service';
import { ProductImagesService } from './product-images.service';
import { ProductsService } from './products.service';

@Module({
  imports: [InventoryModule],
  controllers: [AdminCategoriesController, AdminProductsController],
  providers: [CategoriesService, ProductsService, ProductImagesService],
  exports: [CategoriesService, ProductsService, ProductImagesService],
})
export class CatalogModule {}
