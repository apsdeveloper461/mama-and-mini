import { Controller, Get, Inject, Injectable, Module } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { adminDashboardSchema, type AdminDashboard } from '@mm/contracts';
import { STORE_TIME_ZONE } from '@mm/utils';
import { sql } from 'drizzle-orm';
import { createZodDto } from 'nestjs-zod';
import { AdminAuth } from '../../common/security/auth.decorators';
import { DATABASE, type Database } from '../../database/database.module';
import { SettingsModule, SettingsService } from '../settings/settings.module';

class AdminDashboardDto extends createZodDto(adminDashboardSchema) {}

type WeekRow = { day: string; orders: number; booked: number };
type CountsRow = {
  needs_confirmation: number;
  overdue: number;
  to_pack: number;
  to_ship: number;
  delivery_problems: number;
  returns: number;
  low_stock: number;
  out_of_stock: number;
  failed_emails: number;
  pending_reviews: number;
  has_products: boolean;
  has_rates: boolean;
  team_size: number;
};

/** The Overview page (docs/PLAN.md §3.5 step 1, §5.5 "Overview"): today, the week and the queues. */
@Injectable()
export class DashboardService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly settings: SettingsService,
  ) {}

  async get(): Promise<AdminDashboard> {
    const [cod, claims] = await Promise.all([
      this.settings.get('checkout.cod'),
      this.settings.get('trust.claims'),
    ]);
    const tz = STORE_TIME_ZONE;
    const [week, counts] = await Promise.all([
      // Seven Pakistan-time days ending today, including days with no orders.
      this.db.execute<WeekRow>(sql`
        WITH days AS (
          SELECT generate_series(
            (now() AT TIME ZONE ${tz})::date - 6,
            (now() AT TIME ZONE ${tz})::date,
            interval '1 day'
          )::date AS day
        )
        SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
               count(o.id)::int AS orders,
               coalesce(sum(o.total_minor), 0)::int AS booked
          FROM days d
          LEFT JOIN orders o ON (o.placed_at AT TIME ZONE ${tz})::date = d.day
         GROUP BY d.day
         ORDER BY d.day`),
      this.db.execute<CountsRow>(sql`
        SELECT
          (SELECT count(*)::int FROM orders WHERE status = 'pending_confirmation') AS needs_confirmation,
          (SELECT count(*)::int FROM orders WHERE status = 'pending_confirmation'
              AND placed_at < now() - make_interval(hours => ${cod.confirmationSlaHours})) AS overdue,
          (SELECT count(*)::int FROM orders WHERE status = 'confirmed') AS to_pack,
          (SELECT count(*)::int FROM orders WHERE status = 'packed') AS to_ship,
          (SELECT count(*)::int FROM orders WHERE status = 'delivery_failed') AS delivery_problems,
          (SELECT count(*)::int FROM orders WHERE status IN ('return_requested', 'returned')) AS returns,
          (SELECT count(*)::int FROM product_variants v JOIN products p ON p.id = v.product_id
            WHERE p.status = 'active' AND v.is_active
              AND v.stock_on_hand > 0 AND v.stock_on_hand <= v.low_stock_threshold) AS low_stock,
          (SELECT count(*)::int FROM product_variants v JOIN products p ON p.id = v.product_id
            WHERE p.status = 'active' AND v.is_active AND v.stock_on_hand = 0) AS out_of_stock,
          (SELECT count(*)::int FROM email_messages
            WHERE status = 'failed' AND recipient_type = 'order'
              AND created_at > now() - interval '7 days') AS failed_emails,
          (SELECT count(*)::int FROM reviews WHERE status = 'pending') AS pending_reviews,
          EXISTS (SELECT 1 FROM products WHERE status = 'active') AS has_products,
          EXISTS (SELECT 1 FROM shipping_rates WHERE is_active) AS has_rates,
          (SELECT count(*)::int FROM admin_users WHERE status = 'active') AS team_size`),
    ]);
    const days = [...week].map((row) => ({
      date: row.day,
      orders: row.orders,
      bookedMinor: row.booked,
    }));
    const c = [...counts][0]!;
    const today = days.at(-1) ?? { orders: 0, bookedMinor: 0 };
    return {
      today: { orders: today.orders, bookedMinor: today.bookedMinor },
      week: days,
      queues: {
        needsConfirmation: c.needs_confirmation,
        overdue: c.overdue,
        toPack: c.to_pack,
        toShip: c.to_ship,
        deliveryProblems: c.delivery_problems,
        returns: c.returns,
      },
      stock: { low: c.low_stock, out: c.out_of_stock },
      failedEmails: c.failed_emails,
      pendingReviews: c.pending_reviews,
      setup: {
        hasProducts: c.has_products,
        hasDeliveryRates: c.has_rates,
        hasTeam: c.team_size > 1,
        trustClaimsConfirmed: Object.values(claims).some(Boolean),
      },
    };
  }
}

@ApiTags('Admin dashboard')
@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @AdminAuth(['dashboard:read'])
  @ApiOperation({
    summary: 'Today, the last 7 days, order queues, stock alerts and setup progress',
  })
  @ApiOkResponse({ type: AdminDashboardDto })
  get(): Promise<AdminDashboard> {
    return this.dashboard.get();
  }
}

@Module({
  imports: [SettingsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
