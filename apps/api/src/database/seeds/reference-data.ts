import type { Audience } from '@mm/contracts';
import type { CollectionRule } from '../schema';

/** Reference data seeded in every environment. Inserts never overwrite what admins have edited. */

export const PAKISTAN = { code: 'PK', name: 'Pakistan' } as const;

export const REGIONS = [
  { code: 'PB', name: 'Punjab' },
  { code: 'SD', name: 'Sindh' },
  { code: 'KP', name: 'Khyber Pakhtunkhwa' },
  { code: 'BA', name: 'Balochistan' },
  { code: 'IS', name: 'Islamabad Capital Territory' },
  { code: 'GB', name: 'Gilgit-Baltistan' },
  { code: 'JK', name: 'Azad Jammu & Kashmir' },
] as const;

export type RegionCode = (typeof REGIONS)[number]['code'];

/** Placeholder zones — the owner sets real fees; rates are seeded inactive so checkout stays closed. */
export const ZONES = [
  {
    name: 'Major cities',
    description: 'Large cities with the fastest courier coverage',
    feeMinor: 20_000,
    etaMinDays: 2,
    etaMaxDays: 4,
  },
  {
    name: 'Rest of Pakistan',
    description: 'All other serviceable cities',
    feeMinor: 25_000,
    etaMinDays: 3,
    etaMaxDays: 6,
  },
] as const;

export type ZoneName = (typeof ZONES)[number]['name'];

const MAJOR: ZoneName = 'Major cities';
const REST: ZoneName = 'Rest of Pakistan';

export const CITIES: Array<{ region: RegionCode; name: string; zone: ZoneName }> = [
  // Punjab
  ...['Lahore', 'Faisalabad', 'Rawalpindi', 'Multan', 'Gujranwala', 'Sialkot'].map((name) => ({
    region: 'PB' as const,
    name,
    zone: MAJOR,
  })),
  ...[
    'Bahawalpur',
    'Sargodha',
    'Sheikhupura',
    'Gujrat',
    'Sahiwal',
    'Okara',
    'Rahim Yar Khan',
    'Kasur',
    'Jhang',
    'Dera Ghazi Khan',
    'Chiniot',
    'Kamoke',
    'Wah Cantt',
    'Attock',
    'Jhelum',
    'Chakwal',
    'Mandi Bahauddin',
    'Hafizabad',
    'Vehari',
    'Khanewal',
    'Muzaffargarh',
    'Mianwali',
    'Narowal',
  ].map((name) => ({ region: 'PB' as const, name, zone: REST })),
  // Sindh
  ...['Karachi', 'Hyderabad'].map((name) => ({ region: 'SD' as const, name, zone: MAJOR })),
  ...['Sukkur', 'Larkana', 'Nawabshah', 'Mirpur Khas', 'Jacobabad', 'Shikarpur', 'Thatta'].map(
    (name) => ({ region: 'SD' as const, name, zone: REST }),
  ),
  // Khyber Pakhtunkhwa
  { region: 'KP', name: 'Peshawar', zone: MAJOR },
  ...[
    'Abbottabad',
    'Mardan',
    'Mingora (Swat)',
    'Nowshera',
    'Kohat',
    'Dera Ismail Khan',
    'Mansehra',
    'Charsadda',
    'Bannu',
    'Haripur',
  ].map((name) => ({ region: 'KP' as const, name, zone: REST })),
  // Balochistan
  { region: 'BA', name: 'Quetta', zone: MAJOR },
  ...['Gwadar', 'Turbat', 'Khuzdar', 'Sibi'].map((name) => ({
    region: 'BA' as const,
    name,
    zone: REST,
  })),
  // Islamabad Capital Territory
  { region: 'IS', name: 'Islamabad', zone: MAJOR },
  // Gilgit-Baltistan
  ...['Gilgit', 'Skardu'].map((name) => ({ region: 'GB' as const, name, zone: REST })),
  // Azad Jammu & Kashmir
  ...['Muzaffarabad', 'Mirpur', 'Kotli'].map((name) => ({
    region: 'JK' as const,
    name,
    zone: REST,
  })),
];

type CategorySeed = { name: string; audience?: Audience; children?: CategorySeed[] };

const leaves = (...names: string[]): CategorySeed[] => names.map((name) => ({ name }));

/** Category tree from the Brand Guide (Deals are collections, not categories). */
export const CATEGORY_TREE: CategorySeed[] = [
  {
    name: 'Mini World',
    audience: 'mini',
    children: [
      {
        name: 'Toys & Games',
        children: leaves('Educational Toys', 'Soft Toys', 'RC & Battery Toys', 'Outdoor Play'),
      },
      {
        name: 'Baby Care',
        children: leaves('Feeding & Bottle Warmers', 'Bath & Hygiene', 'Diapering', 'Baby Safety'),
      },
      {
        name: 'Kids Accessories',
        children: leaves('School Bags', 'Lunch Boxes & Bottles', 'Hair Accessories', 'Watches'),
      },
      { name: 'Kids & Baby Wear', children: leaves('Newborn Wear', 'Toddler Wear', 'Kids Wear') },
      {
        name: 'School & Creativity',
        children: leaves('Stationery', 'Art & Craft', 'Activity Books'),
      },
    ],
  },
  {
    name: 'Mama Care',
    audience: 'mama',
    children: [
      { name: 'Skincare & Beauty Tools' },
      { name: 'Hair Care & Styling' },
      {
        name: 'Wellness & Relief',
        children: leaves('Migraine Caps', 'Massagers', 'Heating Pads', 'Posture Correctors'),
      },
      { name: 'Maternity & Nursing' },
    ],
  },
  {
    name: 'Home & Living',
    audience: 'home',
    children: [
      { name: 'Home Décor', children: leaves('Wall Art', 'Lighting', 'Cushions') },
      { name: 'Storage & Organizers' },
      { name: 'Bedding & Bath' },
      { name: 'Cleaning Helpers' },
    ],
  },
  {
    name: 'Kitchen & Dining',
    audience: 'home',
    children: [
      { name: 'Smart Kitchen Gadgets', children: leaves('Choppers', 'Peelers', 'Dispensers') },
      { name: 'Cooking & Baking' },
      { name: 'Food Storage & Containers' },
      { name: 'Serveware & Tea Time' },
    ],
  },
  {
    name: 'Smart Gadgets',
    audience: 'home',
    children: leaves(
      'Mini Appliances',
      'Personal Care Electronics',
      'Mobile & Audio Accessories',
      'LED & Smart Lights',
    ),
  },
  {
    name: 'Gifts & Occasions',
    audience: 'mama',
    children: [
      { name: 'Gifts for Mama', audience: 'mama' },
      { name: 'Gifts for Kids', audience: 'mini' },
      { name: 'Eid & Ramadan, Islamic Essentials' },
      { name: 'Birthday & Party Décor' },
    ],
  },
];

export const COLLECTIONS: Array<{
  slug: string;
  title: string;
  description: string;
  rule: CollectionRule | null;
}> = [
  {
    slug: 'under-rs-999',
    title: 'Under Rs 999',
    description: 'Little joys that are easy on the budget.',
    rule: { type: 'max_price', maxPriceMinor: 99_900 },
  },
  {
    slug: 'new-arrivals',
    title: 'New Arrivals',
    description: 'Fresh finds, hand-picked this month.',
    rule: { type: 'new_arrivals', days: 30 },
  },
  {
    slug: 'bestsellers',
    title: 'Bestsellers',
    description: 'What other mamas are loving right now.',
    rule: { type: 'bestsellers', days: 30, limit: 48 },
  },
  {
    slug: 'bundle-offers',
    title: 'Bundle Offers',
    description: 'Better together — sets and bundles.',
    rule: null,
  },
];

/** HHC supplier sections → store categories (from the Brand Guide's "HHC source" column). */
export const HHC_CATEGORY_MAPPINGS: Array<{ source: string; path: string }> = [
  { source: 'Kids Accessories', path: 'mini-world/kids-accessories' },
  { source: 'Fashion & Apparel', path: 'mini-world/kids-and-baby-wear' },
  { source: 'Books & Stationery', path: 'mini-world/school-and-creativity' },
  { source: 'Health & Beauty', path: 'mama-care' },
  { source: 'Home & Living', path: 'home-and-living' },
  { source: 'Groceries (Baking & Cooking)', path: 'kitchen-and-dining/cooking-and-baking' },
  { source: 'Electronics & Appliances', path: 'smart-gadgets' },
  { source: 'Events & Gifting', path: 'gifts-and-occasions' },
  { source: 'Islamic & Cultural', path: 'gifts-and-occasions/eid-and-ramadan-islamic-essentials' },
];

/** Defaults only; every key is editable in admin Settings. Trust claims start OFF until confirmed (PLAN C10). */
export const DEFAULT_SETTINGS: Record<string, unknown> = {
  'store.profile': {
    name: 'Mama & Mini',
    tagline: 'Love, Care & Everyday Joys',
    descriptor: 'For Mama, Mini and Home',
    supportEmail: null,
    whatsappNumber: null,
    supportHours: {
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
      open: '10:00',
      close: '20:00',
    },
  },
  'checkout.cod': {
    maxOrderMinor: 2_500_000,
    maxOpenOrdersPerPhone: 3,
    duplicateWindowMinutes: 30,
    confirmationSlaHours: 4,
    guestCheckoutEnabled: true,
    botCheckEnabled: true,
    returnWindowDays: 7,
  },
  'trust.claims': {
    cashOnDelivery: false,
    openAndCheck: false,
    easyReturns: false,
    nationwideDelivery: false,
    whatsappSupport: false,
    customerPhotos: false,
  },
  'notifications.orderEmails': {
    pending_confirmation: true,
    confirmed: true,
    packed: true,
    shipped: true,
    delivery_failed: true,
    delivered: true,
    return_requested: true,
    returned: true,
    refunded: true,
    cancelled: true,
  },
  'reviews.homepage': { minApprovedPhotoReviews: 6 },
  'seo.defaults': {
    titleSuffix: 'Mama & Mini',
    description:
      "Shop baby care, kids' toys, home décor, kitchen gadgets and self-care for moms across Pakistan. Cash on delivery, check before you pay, easy returns.",
  },
};
