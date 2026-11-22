import { Body, Controller, Get, Inject, Injectable, Module, Put, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  SETTING_SCHEMAS,
  announcementSettingSchema,
  orderEmailSettingsSchema,
  trustClaimsSettingSchema,
  type SettingKey,
} from '@mm/contracts';
import { eq } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import type { z } from 'zod';
import type { AppRequest } from '../../common/http/app-request';
import { AdminAuth } from '../../common/security/auth.decorators';
import { CurrentAdmin } from '../../common/security/current-principal';
import type { AdminPrincipal } from '../../common/security/principal';
import { DATABASE, type Database } from '../../database/database.module';
import { storeSettings } from '../../database/schema';
import { DEFAULT_SETTINGS } from '../../database/seeds/reference-data';
import { AuditService } from '../audit/audit.module';
import { StorefrontRevalidator } from '../storefront/storefront-revalidator';

type SettingValue<K extends SettingKey> = z.output<(typeof SETTING_SCHEMAS)[K]>;
type RequestMeta = Pick<AppRequest, 'clientIp' | 'headers' | 'id'>;

/**
 * Store settings (docs/PLAN.md §5.5 "Settings"): one JSON value per key, validated by its contract
 * on the way in and on the way out (a stored value that no longer fits falls back to the default).
 */
@Injectable()
export class SettingsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly revalidator: StorefrontRevalidator,
  ) {}

  async get<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const [row] = await this.db
      .select({ value: storeSettings.value })
      .from(storeSettings)
      .where(eq(storeSettings.key, key))
      .limit(1);
    const schema = SETTING_SCHEMAS[key];
    const parsed = schema.safeParse(row?.value ?? DEFAULT_SETTINGS[key]);
    return (parsed.success ? parsed.data : schema.parse(DEFAULT_SETTINGS[key])) as SettingValue<K>;
  }

  async set<K extends SettingKey>(
    key: K,
    value: SettingValue<K>,
    admin: AdminPrincipal,
    request: RequestMeta,
  ): Promise<SettingValue<K>> {
    const before = await this.get(key);
    await this.db.transaction(async (tx) => {
      await tx
        .insert(storeSettings)
        .values({ key, value, updatedBy: admin.adminId })
        .onConflictDoUpdate({
          target: storeSettings.key,
          set: { value, updatedBy: admin.adminId },
        });
      await this.audit.record(
        {
          actor: { type: 'admin', id: admin.adminId, display: admin.name },
          action: 'settings.update',
          entityType: 'setting',
          changes: { key, before, after: value },
          request,
        },
        tx,
      );
    });
    await this.revalidator.siteChanged();
    return value;
  }
}

class TrustClaimsDto extends createZodDto(trustClaimsSettingSchema) {}
class AnnouncementDto extends createZodDto(announcementSettingSchema) {}
class OrderEmailSettingsDto extends createZodDto(orderEmailSettingsSchema) {}

/** Trust claims are a business commitment, so only owners change them (settings:write). */
@ApiTags('Admin settings')
@Controller('admin/settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('trust-claims')
  @AdminAuth(['settings:write'])
  @ApiOperation({ summary: 'Which trust claims the store shows' })
  @ApiOkResponse({ type: TrustClaimsDto })
  getTrustClaims() {
    return this.settings.get('trust.claims');
  }

  @Put('trust-claims')
  @AdminAuth(['settings:write'])
  @ApiOperation({
    summary: 'Switch trust claims on or off (only when the business can deliver them)',
  })
  @ApiOkResponse({ type: TrustClaimsDto })
  setTrustClaims(
    @Body() body: TrustClaimsDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ) {
    return this.settings.set('trust.claims', body, admin, req);
  }

  @Get('order-emails')
  @AdminAuth(['settings:write'])
  @ApiOperation({ summary: 'Which order statuses email the customer' })
  @ApiOkResponse({ type: OrderEmailSettingsDto })
  getOrderEmails() {
    return this.settings.get('notifications.orderEmails');
  }

  @Put('order-emails')
  @AdminAuth(['settings:write'])
  @ApiOperation({ summary: 'Switch customer emails on or off per order status' })
  @ApiOkResponse({ type: OrderEmailSettingsDto })
  setOrderEmails(
    @Body() body: OrderEmailSettingsDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ) {
    return this.settings.set('notifications.orderEmails', body, admin, req);
  }
}

/** Homepage content editors (content:write). */
@ApiTags('Admin content')
@Controller('admin/content')
export class ContentController {
  constructor(private readonly settings: SettingsService) {}

  @Get('announcement')
  @AdminAuth(['content:write'])
  @ApiOperation({ summary: 'The announcement bar above the storefront header' })
  @ApiOkResponse({ type: AnnouncementDto })
  getAnnouncement() {
    return this.settings.get('content.announcement');
  }

  @Put('announcement')
  @AdminAuth(['content:write'])
  @ApiOperation({ summary: 'Change or switch off the announcement bar' })
  @ApiOkResponse({ type: AnnouncementDto })
  setAnnouncement(
    @Body() body: AnnouncementDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AppRequest,
  ) {
    return this.settings.set('content.announcement', body, admin, req);
  }
}

@Module({
  controllers: [SettingsController, ContentController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
