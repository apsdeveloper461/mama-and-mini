import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  index,
  integer,
  pgTable,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, money, updatedAt } from './_columns';

/** Country allow-list (PLAN §6.2). Only PK is enabled at launch. */
export const countries = pgTable('countries', {
  code: char('code', { length: 2 }).primaryKey(),
  name: text('name').notNull(),
  isEnabled: boolean('is_enabled').notNull().default(false),
  sortOrder: smallint('sort_order').notNull().default(0),
});

export const regions = pgTable(
  'regions',
  {
    id: id(),
    countryCode: char('country_code', { length: 2 })
      .notNull()
      .references(() => countries.code),
    name: text('name').notNull(),
    code: text('code').notNull(),
    sortOrder: smallint('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [uniqueIndex('regions_country_code_uq').on(t.countryCode, t.code)],
);

export const shippingZones = pgTable('shipping_zones', {
  id: id(),
  name: text('name').notNull().unique(),
  description: text('description'),
  createdAt: createdAt(),
});

export const cities = pgTable(
  'cities',
  {
    id: id(),
    regionId: uuid('region_id')
      .notNull()
      .references(() => regions.id),
    name: text('name').notNull(),
    zoneId: uuid('zone_id').references(() => shippingZones.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').notNull().default(true),
  },
  (t) => [
    uniqueIndex('cities_region_name_uq').on(t.regionId, sql`lower(${t.name})`),
    index('cities_zone_idx').on(t.zoneId),
  ],
);

/** One active rate per zone at launch. Seeded inactive so checkout stays closed until the owner sets prices. */
export const shippingRates = pgTable(
  'shipping_rates',
  {
    id: id(),
    zoneId: uuid('zone_id')
      .notNull()
      .unique()
      .references(() => shippingZones.id, { onDelete: 'cascade' }),
    feeMinor: money('fee_minor').notNull(),
    freeOverMinor: money('free_over_minor'),
    etaMinDays: integer('eta_min_days').notNull(),
    etaMaxDays: integer('eta_max_days').notNull(),
    isActive: boolean('is_active').notNull().default(false),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('shipping_rates_fee_chk', sql`${t.feeMinor} >= 0`),
    check(
      'shipping_rates_eta_chk',
      sql`${t.etaMinDays} >= 0 AND ${t.etaMaxDays} >= ${t.etaMinDays}`,
    ),
  ],
);
