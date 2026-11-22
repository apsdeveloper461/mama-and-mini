import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Module,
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
  adminShippingCitySchema,
  adminShippingSchema,
  adminShippingZoneSchema,
  shippingCityCreateSchema,
  shippingCityUpdateSchema,
  shippingZoneInputSchema,
  storeCityListSchema,
  storeDeliveryEstimateSchema,
  storeDeliveryQuerySchema,
  type AdminShipping,
  type AdminShippingCity,
  type AdminShippingZone,
  type StoreCityList,
  type StoreDeliveryEstimate,
} from '@mm/contracts';
import { and, asc, count, eq, isNotNull, ne, sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import type { z } from 'zod';
import { AppError } from '../../common/errors/app-error';
import type { AppRequest } from '../../common/http/app-request';
import { AdminAuth, Public } from '../../common/security/auth.decorators';
import { CurrentAdmin } from '../../common/security/current-principal';
import type { AdminPrincipal } from '../../common/security/principal';
import { DATABASE, type Database, type DbOrTx } from '../../database/database.module';
import { cities, countries, regions, shippingRates, shippingZones } from '../../database/schema';
import { AuditService } from '../audit/audit.module';
import { fieldProblem, uniqueViolation } from '../catalog/catalog-errors';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';

type ZoneInput = z.output<typeof shippingZoneInputSchema>;
type CityCreate = z.output<typeof shippingCityCreateSchema>;
type CityUpdate = z.output<typeof shippingCityUpdateSchema>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

/**
 * Where the store delivers and what it costs (docs/PLAN.md §6.2). Only cities in enabled countries
 * that belong to a zone are offered; a city's fee and timing come from its zone's rate once that
 * rate is switched on. Staff changes are audited and refresh the storefront's delivery estimates.
 */
@Injectable()
export class ShippingService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly revalidator: StorefrontRevalidator,
  ) {}

  // ── Storefront ───────────────────────────────────────────────────────────

  async cities(): Promise<StoreCityList> {
    const rows = await this.db
      .select({ id: cities.id, name: cities.name, region: regions.name })
      .from(cities)
      .innerJoin(regions, eq(regions.id, cities.regionId))
      .innerJoin(countries, eq(countries.code, regions.countryCode))
      .where(
        and(
          eq(cities.isActive, true),
          isNotNull(cities.zoneId),
          eq(regions.isActive, true),
          eq(countries.isEnabled, true),
        ),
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

  // ── Admin ────────────────────────────────────────────────────────────────

  async overview(): Promise<AdminShipping> {
    const [[country], regionRows, zoneRows, cityRows] = await Promise.all([
      this.db
        .select({ code: countries.code, name: countries.name })
        .from(countries)
        .where(eq(countries.isEnabled, true))
        .orderBy(asc(countries.sortOrder))
        .limit(1),
      this.db
        .select({ id: regions.id, code: regions.code, name: regions.name })
        .from(regions)
        .innerJoin(countries, eq(countries.code, regions.countryCode))
        .where(and(eq(countries.isEnabled, true), eq(regions.isActive, true)))
        .orderBy(asc(regions.sortOrder), asc(regions.name)),
      this.zones(),
      this.db
        .select({
          id: cities.id,
          name: cities.name,
          regionId: cities.regionId,
          zoneId: cities.zoneId,
          isActive: cities.isActive,
        })
        .from(cities)
        .orderBy(asc(cities.name)),
    ]);
    return {
      country: country ?? { code: 'PK', name: 'Pakistan' },
      regions: regionRows,
      zones: zoneRows,
      cities: cityRows,
    };
  }

  async createZone(input: ZoneInput, admin: AdminPrincipal, request: RequestMeta) {
    const id = await this.write(async (tx) => {
      const [zone] = await tx
        .insert(shippingZones)
        .values({ name: input.name, description: input.description || null })
        .returning({ id: shippingZones.id });
      await tx.insert(shippingRates).values({ zoneId: zone!.id, ...input.rate });
      await this.record(tx, admin, request, 'shipping.zone_create', 'shipping_zone', zone!.id, {
        name: input.name,
        rate: input.rate,
      });
      return zone!.id;
    });
    return this.zone(id);
  }

  async updateZone(id: string, input: ZoneInput, admin: AdminPrincipal, request: RequestMeta) {
    await this.write(async (tx) => {
      const before = await this.requireZone(id, tx);
      await tx
        .update(shippingZones)
        .set({ name: input.name, description: input.description || null })
        .where(eq(shippingZones.id, id));
      await tx
        .insert(shippingRates)
        .values({ zoneId: id, ...input.rate })
        .onConflictDoUpdate({ target: shippingRates.zoneId, set: input.rate });
      await this.record(tx, admin, request, 'shipping.zone_update', 'shipping_zone', id, {
        before: { name: before.name, rate: before.rate },
        after: { name: input.name, rate: input.rate },
      });
    });
    return this.zone(id);
  }

  /** Only an empty zone can go: its cities would otherwise lose their delivery price. */
  async deleteZone(id: string, admin: AdminPrincipal, request: RequestMeta): Promise<void> {
    await this.write(async (tx) => {
      const zone = await this.requireZone(id, tx);
      if (zone.cityCount > 0) {
        throw new AppError(
          'CONFLICT',
          `${zone.cityCount} ${zone.cityCount === 1 ? 'city is' : 'cities are'} in this zone. Move ${
            zone.cityCount === 1 ? 'it' : 'them'
          } to another zone first.`,
        );
      }
      await tx.delete(shippingZones).where(eq(shippingZones.id, id));
      await this.record(tx, admin, request, 'shipping.zone_delete', 'shipping_zone', id, {
        name: zone.name,
      });
    });
  }

  async createCity(input: CityCreate, admin: AdminPrincipal, request: RequestMeta) {
    const city = await this.write(async (tx) => {
      const [region] = await tx
        .select({ id: regions.id })
        .from(regions)
        .where(and(eq(regions.id, input.regionId), eq(regions.isActive, true)))
        .limit(1);
      if (!region) throw fieldProblem('VALIDATION_FAILED', 'regionId', 'Choose a province.');
      if (input.zoneId) await this.requireZone(input.zoneId, tx, 'zoneId');
      await this.assertCityNameFree(tx, input.regionId, input.name, null);
      const [row] = await tx
        .insert(cities)
        .values({ name: input.name, regionId: input.regionId, zoneId: input.zoneId })
        .returning();
      await this.record(tx, admin, request, 'shipping.city_create', 'city', row!.id, {
        name: input.name,
        zoneId: input.zoneId,
      });
      return row!;
    });
    return toAdminCity(city);
  }

  async updateCity(
    id: string,
    input: CityUpdate,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<AdminShippingCity> {
    const city = await this.write(async (tx) => {
      const [current] = await tx.select().from(cities).where(eq(cities.id, id)).limit(1);
      if (!current) throw AppError.notFound('City not found.');
      if (input.zoneId) await this.requireZone(input.zoneId, tx, 'zoneId');
      if (input.name !== undefined) {
        await this.assertCityNameFree(tx, current.regionId, input.name, id);
      }
      const [row] = await tx.update(cities).set(input).where(eq(cities.id, id)).returning();
      await this.record(tx, admin, request, 'shipping.city_update', 'city', id, {
        fields: Object.keys(input),
        before: { name: current.name, zoneId: current.zoneId, isActive: current.isActive },
      });
      return row!;
    });
    return toAdminCity(city);
  }

  // ── internals ────────────────────────────────────────────────────────────

  /** Runs a staff change, then refreshes the storefront's delivery information. */
  private async write<T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> {
    let result: T;
    try {
      result = await this.db.transaction(work);
    } catch (error) {
      const constraint = uniqueViolation(error);
      if (constraint?.startsWith('shipping_zones')) {
        throw fieldProblem('CONFLICT', 'name', 'Another zone already has this name.');
      }
      if (constraint?.startsWith('cities')) {
        throw fieldProblem('CONFLICT', 'name', 'This province already has a city with that name.');
      }
      throw error;
    }
    await this.revalidator.shippingChanged();
    return result;
  }

  private async zones(tx: DbOrTx = this.db, id?: string): Promise<AdminShippingZone[]> {
    const rows = await tx
      .select({
        id: shippingZones.id,
        name: shippingZones.name,
        description: shippingZones.description,
        feeMinor: shippingRates.feeMinor,
        freeOverMinor: shippingRates.freeOverMinor,
        etaMinDays: shippingRates.etaMinDays,
        etaMaxDays: shippingRates.etaMaxDays,
        isActive: shippingRates.isActive,
        cityCount: sql<number>`(SELECT count(*)::int FROM ${cities} WHERE ${cities.zoneId} = ${shippingZones.id})`,
      })
      .from(shippingZones)
      .leftJoin(shippingRates, eq(shippingRates.zoneId, shippingZones.id))
      .where(id ? eq(shippingZones.id, id) : undefined)
      .orderBy(asc(shippingZones.name));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? '',
      rate:
        row.feeMinor === null
          ? null
          : {
              feeMinor: row.feeMinor,
              freeOverMinor: row.freeOverMinor,
              etaMinDays: row.etaMinDays!,
              etaMaxDays: row.etaMaxDays!,
              isActive: row.isActive!,
            },
      cityCount: row.cityCount,
    }));
  }

  private async zone(id: string): Promise<AdminShippingZone> {
    const [zone] = await this.zones(this.db, id);
    if (!zone) throw AppError.notFound('Delivery zone not found.');
    return zone;
  }

  private async requireZone(id: string, tx: DbOrTx, field?: string): Promise<AdminShippingZone> {
    const [zone] = await this.zones(tx, id);
    if (!zone) {
      throw field
        ? fieldProblem('VALIDATION_FAILED', field, 'Choose a delivery zone.')
        : AppError.notFound('Delivery zone not found.');
    }
    return zone;
  }

  private async assertCityNameFree(
    tx: DbOrTx,
    regionId: string,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const [{ taken }] = (await tx
      .select({ taken: count() })
      .from(cities)
      .where(
        and(
          eq(cities.regionId, regionId),
          sql`lower(${cities.name}) = lower(${name})`,
          exceptId ? ne(cities.id, exceptId) : undefined,
        ),
      )) as [{ taken: number }];
    if (taken > 0) {
      throw fieldProblem('CONFLICT', 'name', 'This province already has a city with that name.');
    }
  }

  private record(
    tx: DbOrTx,
    admin: AdminPrincipal,
    request: RequestMeta,
    action: string,
    entityType: string,
    entityId: string,
    changes: Record<string, unknown>,
  ) {
    return this.audit.record(
      {
        actor: { type: 'admin', id: admin.adminId, display: admin.name },
        action,
        entityType,
        entityId,
        changes,
        request,
      },
      tx,
    );
  }
}

function toAdminCity(row: typeof cities.$inferSelect): AdminShippingCity {
  return {
    id: row.id,
    name: row.name,
    regionId: row.regionId,
    zoneId: row.zoneId,
    isActive: row.isActive,
  };
}

class StoreCityListDto extends createZodDto(storeCityListSchema) {}
class StoreDeliveryQueryDto extends createZodDto(storeDeliveryQuerySchema) {}
class StoreDeliveryEstimateDto extends createZodDto(storeDeliveryEstimateSchema) {}
class AdminShippingDto extends createZodDto(adminShippingSchema) {}
class AdminShippingZoneDto extends createZodDto(adminShippingZoneSchema) {}
class AdminShippingCityDto extends createZodDto(adminShippingCitySchema) {}
class ShippingZoneInputDto extends createZodDto(shippingZoneInputSchema) {}
class ShippingCityCreateDto extends createZodDto(shippingCityCreateSchema) {}
class ShippingCityUpdateDto extends createZodDto(shippingCityUpdateSchema) {}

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

/** Delivery zones, rates and cities (settings:shipping: owners and store managers). */
@ApiTags('Admin shipping')
@Controller('admin/shipping')
export class AdminShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get()
  @AdminAuth(['settings:shipping'])
  @ApiOperation({ summary: 'Provinces, delivery zones with their rates, and cities' })
  @ApiOkResponse({ type: AdminShippingDto })
  overview() {
    return this.shipping.overview();
  }

  @Post('zones')
  @AdminAuth(['settings:shipping'])
  @ApiOperation({ summary: 'Add a delivery zone with its rate' })
  @ApiCreatedResponse({ type: AdminShippingZoneDto })
  createZone(
    @Body() body: ShippingZoneInputDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ) {
    return this.shipping.createZone(body, admin, req);
  }

  @Put('zones/:id')
  @AdminAuth(['settings:shipping'])
  @ApiOperation({ summary: 'Change a zone and its rate, or switch delivery there on or off' })
  @ApiOkResponse({ type: AdminShippingZoneDto })
  updateZone(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ShippingZoneInputDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ) {
    return this.shipping.updateZone(id, body, admin, req);
  }

  @Delete('zones/:id')
  @HttpCode(204)
  @AdminAuth(['settings:shipping'])
  @ApiOperation({ summary: 'Delete an empty zone' })
  @ApiNoContentResponse()
  deleteZone(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ) {
    return this.shipping.deleteZone(id, admin, req);
  }

  @Post('cities')
  @AdminAuth(['settings:shipping'])
  @ApiOperation({ summary: 'Add a city to a province and zone' })
  @ApiCreatedResponse({ type: AdminShippingCityDto })
  createCity(
    @Body() body: ShippingCityCreateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ) {
    return this.shipping.createCity(body, admin, req);
  }

  @Patch('cities/:id')
  @AdminAuth(['settings:shipping'])
  @ApiOperation({ summary: 'Rename a city, move it to another zone, or stop delivering there' })
  @ApiOkResponse({ type: AdminShippingCityDto })
  updateCity(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ShippingCityUpdateDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ) {
    return this.shipping.updateCity(id, body, admin, req);
  }
}

@Module({
  controllers: [StoreShippingController, AdminShippingController],
  providers: [ShippingService],
  exports: [ShippingService],
})
export class ShippingModule {}
