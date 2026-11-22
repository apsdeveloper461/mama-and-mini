import { z } from 'zod';
import { moneyMinorSchema } from './catalog-admin';

/**
 * Where the store delivers and what it costs (docs/PLAN.md §6.2): cities belong to a province and a
 * delivery zone; each zone has one rate (fee, free-delivery threshold, delivery time) that stays
 * off until the owner switches it on, and checkout delivers only where a rate is on.
 */

const name = (label: string) =>
  z.string().trim().min(2, `Enter a ${label} name`).max(60, 'Use at most 60 characters');

const days = z
  .number({ message: 'Enter a number of days' })
  .int('Use whole days')
  .min(0, "Days can't be negative")
  .max(60, 'Use at most 60 days');

export const shippingRateInputSchema = z
  .object({
    /** Zero is allowed: free delivery for the whole zone. */
    feeMinor: z
      .number({ message: 'Enter the delivery fee' })
      .int()
      .min(0, "The fee can't be negative")
      .max(2_000_000_000),
    freeOverMinor: moneyMinorSchema.nullable(),
    etaMinDays: days,
    etaMaxDays: days,
    isActive: z.boolean(),
  })
  .strict()
  .refine((rate) => rate.etaMaxDays >= rate.etaMinDays, {
    path: ['etaMaxDays'],
    message: 'The latest day must be on or after the earliest',
  });
export type ShippingRateInput = z.infer<typeof shippingRateInputSchema>;

export const shippingZoneInputSchema = z
  .object({
    name: name('zone'),
    description: z.string().trim().max(200, 'Use at most 200 characters').default(''),
    rate: shippingRateInputSchema,
  })
  .strict();
export type ShippingZoneInput = z.input<typeof shippingZoneInputSchema>;

export const shippingCityCreateSchema = z
  .object({
    name: name('city'),
    regionId: z.uuid({ message: 'Choose a province' }),
    zoneId: z.uuid({ message: 'Choose a delivery zone' }).nullable(),
  })
  .strict();
export type ShippingCityCreate = z.infer<typeof shippingCityCreateSchema>;

export const shippingCityUpdateSchema = z
  .object({
    name: name('city').optional(),
    zoneId: z.uuid().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((update) => Object.keys(update).length > 0, { message: 'Nothing to change' });
export type ShippingCityUpdate = z.infer<typeof shippingCityUpdateSchema>;

export const adminShippingRateSchema = z.object({
  feeMinor: z.number().int(),
  freeOverMinor: z.number().int().nullable(),
  etaMinDays: z.number().int(),
  etaMaxDays: z.number().int(),
  isActive: z.boolean(),
});

export const adminShippingZoneSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  rate: adminShippingRateSchema.nullable(),
  cityCount: z.number().int(),
});
export type AdminShippingZone = z.infer<typeof adminShippingZoneSchema>;

export const adminShippingCitySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  regionId: z.uuid(),
  zoneId: z.uuid().nullable(),
  isActive: z.boolean(),
});
export type AdminShippingCity = z.infer<typeof adminShippingCitySchema>;

export const adminShippingSchema = z.object({
  /** Only Pakistan is enabled at launch; other countries stay off (docs/PLAN.md §6.2). */
  country: z.object({ code: z.string(), name: z.string() }),
  regions: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  zones: z.array(adminShippingZoneSchema),
  cities: z.array(adminShippingCitySchema),
});
export type AdminShipping = z.infer<typeof adminShippingSchema>;
