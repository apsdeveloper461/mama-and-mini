import type { Audience } from './enums';

export type CategorySeed = { name: string; audience?: Audience; children?: CategorySeed[] };

const leaves = (...names: string[]): CategorySeed[] => names.map((name) => ({ name }));

/**
 * Category tree from the Brand Guide (Deals are collections, not categories). Seeds the database and
 * serves as the storefront navigation fallback; once seeded, admins manage categories in the dashboard.
 */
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
