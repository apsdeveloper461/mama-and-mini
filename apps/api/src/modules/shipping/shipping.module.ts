import { Controller, Get, Inject, Injectable, Module, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  storeCityListSchema,
  storeDeliveryEstimateSchema,
  storeDeliveryQuerySchema,
  type StoreCityList,
  type StoreDeliveryEstimate,
} from '@mm/contracts';
import { and, asc, eq } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { AppError } from '../../common/errors/app-error';
import { Public } from '../../common/security/auth.decorators';
import { DATABASE, type Database } from '../../database/database.module';
import { cities, countries, regions, shippingRates } from '../../database/schema';

/**
 * Where the store delivers and what it costs (docs/PLAN.md §6.2). Only cities in enabled countries
 * are offered; a city's fee and timing come from its zone's rate once that rate is switched on.
 */
@Injectable()
export class ShippingService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async cities(): Promise<StoreCityList> {
    const rows = await this.db
      .select({ id: cities.id, name: cities.name, region: regions.name })
      .from(cities)
      .innerJoin(regions, eq(regions.id, cities.regionId))
      .innerJoin(countries, eq(countries.code, regions.countryCode))
      .where(
        and(eq(cities.isActive, true), eq(regions.isActive, true), eq(countries.isEnabled, true)),
      )
      .orderBy(asc(cities.name));
    return { cities: rows };
  }

  async estimate(cityId: string): Promise<StoreDeliveryEstimate> {
    const [row] = await this.db
      .select({
        id: cities.id,
        name: cities.name,
        feeMinor: shippingRates.feeMinor,
        freeOverMinor: shippingRates.freeOverMinor,
        etaMinDays: shippingRates.etaMinDays,
        etaMaxDays: shippingRates.etaMaxDays,
        rateActive: shippingRates.isActive,
      })
      .from(cities)
      .innerJoin(regions, eq(regions.id, cities.regionId))
      .innerJoin(countries, eq(countries.code, regions.countryCode))
      .leftJoin(shippingRates, eq(shippingRates.zoneId, cities.zoneId))
      .where(
        and(
          eq(cities.id, cityId),
          eq(cities.isActive, true),
          eq(regions.isActive, true),
          eq(countries.isEnabled, true),
        ),
      )
      .limit(1);
    if (!row) throw AppError.notFound("We don't deliver to that city yet.");
    const available = row.rateActive === true;
    return {
      city: { id: row.id, name: row.name },
      available,
      feeMinor: available ? row.feeMinor : null,
      freeOverMinor: available ? row.freeOverMinor : null,
      etaMinDays: available ? row.etaMinDays : null,
      etaMaxDays: available ? row.etaMaxDays : null,
    };
  }
}

class StoreCityListDto extends createZodDto(storeCityListSchema) {}
class StoreDeliveryQueryDto extends createZodDto(storeDeliveryQuerySchema) {}
class StoreDeliveryEstimateDto extends createZodDto(storeDeliveryEstimateSchema) {}

@ApiTags('Store')
@Controller('store/shipping')
export class StoreShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get('cities')
  @Public()
  @ApiOperation({ summary: 'Cities the store delivers to' })
  @ApiOkResponse({ type: StoreCityListDto })
  cities() {
    return this.shipping.cities();
  }

  @Get('estimate')
  @Public()
  @ApiOperation({ summary: 'Delivery fee and timing for a city (when its rate is confirmed)' })
  @ApiOkResponse({ type: StoreDeliveryEstimateDto })
  estimate(@Query() query: StoreDeliveryQueryDto) {
    return this.shipping.estimate(query.city);
  }
}

@Module({
  controllers: [StoreShippingController],
  providers: [ShippingService],
  exports: [ShippingService],
})
export class ShippingModule {}
