import { Controller, Get, Module } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { storeHomeSchema, storeSiteSchema } from '@mm/contracts';
import { createZodDto } from 'nestjs-zod';
import { Public } from '../../common/security/auth.decorators';
import { SettingsModule } from '../settings/settings.module';
import { StoreService } from './store.service';

class StoreSiteDto extends createZodDto(storeSiteSchema) {}
class StoreHomeDto extends createZodDto(storeHomeSchema) {}

/**
 * Public storefront reads. The storefront caches them and the API tells it when to refresh
 * (StorefrontRevalidator), so these stay cheap even under heavy traffic.
 */
@ApiTags('Store')
@Controller('store')
export class StoreController {
  constructor(private readonly store: StoreService) {}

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
}

@Module({
  imports: [SettingsModule],
  controllers: [StoreController],
  providers: [StoreService],
})
export class StoreModule {}
