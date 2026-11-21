import type { Permission } from '@mm/contracts';
import {
  Boxes,
  FolderTree,
  House,
  LayoutDashboard,
  LayoutGrid,
  Package,
  ScrollText,
  Settings,
  ShoppingBag,
  Star,
  TicketPercent,
  Truck,
  Upload,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Hides the item for roles without it (UX only — the API enforces every permission). */
  permission: Permission;
  /** One-line purpose, shown on the section's landing state. */
  summary: string;
};

export type NavGroup = { label: string | null; items: NavItem[] };

/** Admin module map (docs/PLAN.md §4.2). */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: null,
    items: [
      {
        label: 'Overview',
        href: '/',
        icon: LayoutDashboard,
        permission: 'dashboard:read',
        summary: 'Today at a glance and what needs attention.',
      },
    ],
  },
  {
    label: 'Sales',
    items: [
      {
        label: 'Orders',
        href: '/orders',
        icon: ShoppingBag,
        permission: 'order:read',
        summary: 'Confirm, pack and ship COD orders with a full timeline.',
      },
      {
        label: 'Customers',
        href: '/customers',
        icon: Users,
        permission: 'customer:read',
        summary: 'Customer profiles, order history and COD blocks.',
      },
    ],
  },
  {
    label: 'Catalog',
    items: [
      {
        label: 'Products',
        href: '/products',
        icon: Package,
        permission: 'product:read',
        summary: 'Products, variants, prices, images and visibility.',
      },
      {
        label: 'Inventory',
        href: '/inventory',
        icon: Boxes,
        permission: 'inventory:read',
        summary: 'Stock levels, adjustments and movement history.',
      },
      {
        label: 'Categories',
        href: '/categories',
        icon: FolderTree,
        permission: 'catalog:structure',
        summary: 'The category tree customers browse.',
      },
      {
        label: 'Collections',
        href: '/collections',
        icon: LayoutGrid,
        permission: 'catalog:structure',
        summary: 'Deal and campaign collections.',
      },
      {
        label: 'Import',
        href: '/import',
        icon: Upload,
        permission: 'product:import',
        summary: 'Bulk-import products from an HHC CSV export.',
      },
    ],
  },
  {
    label: 'Marketing',
    items: [
      {
        label: 'Promo codes',
        href: '/promo-codes',
        icon: TicketPercent,
        permission: 'promo:read',
        summary: 'Discount codes, limits and usage.',
      },
      {
        label: 'Homepage',
        href: '/homepage',
        icon: House,
        permission: 'content:write',
        summary: 'Hero slides, banners and the announcement bar.',
      },
      {
        label: 'Reviews',
        href: '/reviews',
        icon: Star,
        permission: 'review:moderate',
        summary: 'Approve or reject customer photo reviews.',
      },
    ],
  },
  {
    label: 'Store',
    items: [
      {
        label: 'Shipping',
        href: '/shipping',
        icon: Truck,
        permission: 'settings:shipping',
        summary: 'Countries, cities, zones and delivery rates.',
      },
      {
        label: 'Settings',
        href: '/settings',
        icon: Settings,
        permission: 'settings:write',
        summary: 'Store profile, COD rules, trust claims and emails.',
      },
    ],
  },
  {
    label: 'Admin',
    items: [
      {
        label: 'Team',
        href: '/team',
        icon: UserCog,
        permission: 'admin_user:manage',
        summary: 'Staff accounts, roles and sessions.',
      },
      {
        label: 'Audit log',
        href: '/audit-log',
        icon: ScrollText,
        permission: 'audit:read',
        summary: 'Who changed what, and when.',
      },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

/** Bottom tab bar on phones (docs/PLAN.md §5.5); everything else lives under "More". */
export const MOBILE_TABS = ['/', '/orders', '/products'] as const;

export function findNavItem(pathname: string): NavItem | undefined {
  if (pathname === '/') return NAV_ITEMS[0];
  return NAV_ITEMS.find(
    (item) => item.href !== '/' && (pathname === item.href || pathname.startsWith(`${item.href}/`)),
  );
}
