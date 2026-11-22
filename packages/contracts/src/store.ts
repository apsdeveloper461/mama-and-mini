import { z } from 'zod';
import { codSettingsSchema } from './checkout';
import { AUDIENCES } from './enums';
import { orderEmailSettingsSchema } from './orders-admin';

/** Public storefront contracts (docs/PLAN.md §4.1, §5.4) and the settings that shape the home page. */

// ── Settings ───────────────────────────────────────────────────────────────

/** Brand-guide trust points; each stays off until the business confirms it (docs/PLAN.md C10). */
export const TRUST_CLAIM_KEYS = [
  'cashOnDelivery',
  'openAndCheck',
  'easyReturns',
  'nationwideDelivery',
  'whatsappSupport',
  'customerPhotos',
] as const;
export type TrustClaimKey = (typeof TRUST_CLAIM_KEYS)[number];

/**
 * What customers read for each claim, the policy page behind it, and what has to be true before
 * staff switch it on. Shared so the admin toggle and the storefront strip can never disagree.
 */
export const TRUST_CLAIMS: Record<
  TrustClaimKey,
  { title: string; detail: string; href: string; requirement: string }
> = {
  cashOnDelivery: {
    title: 'Cash on Delivery',
    detail: 'Pay when it arrives',
    href: '/cash-on-delivery',
    requirement: 'Every order can be paid in cash to the courier.',
  },
  openAndCheck: {
    title: 'Open & check',
    detail: 'Before you pay',
    href: '/cash-on-delivery#open-and-check',
    requirement: 'Your courier lets customers open the parcel before paying.',
  },
  easyReturns: {
    title: '7-day easy returns',
    detail: "If it's not right",
    href: '/returns',
    requirement: 'You accept returns for 7 days and the Returns page explains how.',
  },
  nationwideDelivery: {
    title: 'Nationwide delivery',
    detail: 'Across Pakistan',
    href: '/delivery',
    requirement: 'You deliver to every city customers can pick at checkout.',
  },
  whatsappSupport: {
    title: 'WhatsApp support',
    detail: 'Real people, quick replies',
    href: '/contact',
    requirement: 'Someone answers the WhatsApp number during support hours.',
  },
  customerPhotos: {
    title: 'Real customer photos',
    detail: 'In our reviews',
    href: '/#reviews',
    requirement: 'Approved reviews with genuine customer photos are on the site.',
  },
};

export const trustClaimsSettingSchema = z
  .object(
    Object.fromEntries(TRUST_CLAIM_KEYS.map((key) => [key, z.boolean()])) as Record<
      TrustClaimKey,
      z.ZodBoolean
    >,
  )
  .strict();
export type TrustClaimsSetting = z.infer<typeof trustClaimsSettingSchema>;

/** A same-site path such as /collections/under-rs-999 (no external links in the announcement). */
const sitePath = z
  .string()
  .trim()
  .max(200)
  .regex(/^\/(?!\/)[^\s]*$/, 'Use a page on this site, starting with /');

export const announcementSettingSchema = z
  .object({
    enabled: z.boolean(),
    text: z.string().trim().max(120, 'Keep it under 120 characters'),
    href: sitePath.or(z.literal('')).default(''),
  })
  .strict()
  .refine((value) => !value.enabled || value.text.length >= 3, {
    path: ['text'],
    message: 'Write the announcement before switching it on',
  });
export type AnnouncementSetting = z.input<typeof announcementSettingSchema>;

/** When the homepage photo-review section appears (PLAN §2.4 C8: never with invented reviews). */
export const reviewsHomepageSettingSchema = z
  .object({ minApprovedPhotoReviews: z.number().int().min(1).max(50) })
  .strict();

/** Settings an admin can read and change, and the contract each value follows. */
export const SETTING_SCHEMAS = {
  'trust.claims': trustClaimsSettingSchema,
  'content.announcement': announcementSettingSchema,
  'checkout.cod': codSettingsSchema,
  'notifications.orderEmails': orderEmailSettingsSchema,
  'reviews.homepage': reviewsHomepageSettingSchema,
} as const;
export type SettingKey = keyof typeof SETTING_SCHEMAS;
export const SETTING_KEYS = Object.keys(SETTING_SCHEMAS) as SettingKey[];

// ── Store catalog ──────────────────────────────────────────────────────────

export const storeImageSchema = z.object({
  /** A mid-size rendition, for browsers that ignore srcSet. */
  url: z.url(),
  alt: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  srcSet: z.array(z.object({ width: z.number().int(), url: z.url() })),
});
export type StoreImage = z.infer<typeof storeImageSchema>;

export const storeProductCardSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  image: storeImageSchema.nullable(),
  /** What the customer pays now: the lowest current price across sellable variants. */
  priceMinor: z.number().int(),
  /** The regular price, only when `priceMinor` is a sale price. */
  compareAtMinor: z.number().int().nullable(),
  discountPercent: z.number().int().nullable(),
  inStock: z.boolean(),
  /** Published in the last 30 days. */
  isNew: z.boolean(),
  isBestseller: z.boolean(),
  /** Has sizes/colours to choose before adding to the cart. */
  hasOptions: z.boolean(),
});
export type StoreProductCard = z.infer<typeof storeProductCardSchema>;

const navLeaf = z.object({
  name: z.string(),
  slug: z.string(),
  path: z.string(),
  audience: z.enum(AUDIENCES).nullable(),
});
const navMiddle = navLeaf.extend({
  children: z.array(navLeaf.extend({ children: z.array(z.never()) })),
});
export const storeNavCategorySchema = navLeaf.extend({ children: z.array(navMiddle) });
export type StoreNavCategory = {
  name: string;
  slug: string;
  path: string;
  audience: (typeof AUDIENCES)[number] | null;
  children: StoreNavCategory[];
};

/** Everything every page needs: menus, the announcement bar and the confirmed trust claims. */
export const storeSiteSchema = z.object({
  categories: z.array(storeNavCategorySchema),
  announcement: z.object({ text: z.string(), href: z.string().nullable() }).nullable(),
  /** Only the claims the business has confirmed, in the brand guide's order. */
  trustClaims: z.array(z.enum(TRUST_CLAIM_KEYS)),
});
export type StoreSite = {
  categories: StoreNavCategory[];
  announcement: { text: string; href: string | null } | null;
  trustClaims: TrustClaimKey[];
};

export const storeHomeSchema = z.object({
  bestsellers: z.array(storeProductCardSchema),
  underRs999: z.array(storeProductCardSchema),
  newArrivals: z.array(storeProductCardSchema),
});
export type StoreHome = z.infer<typeof storeHomeSchema>;

/** Cache tags the storefront uses; the API names them when it asks for a refresh. */
export const STORE_CACHE_TAGS = {
  site: 'site',
  home: 'home',
  product: (slug: string) => `product:${slug}`,
  category: (path: string) => `category:${path}`,
  catalog: 'catalog',
  /** Cities, zones and delivery rates. */
  shipping: 'shipping',
} as const;
