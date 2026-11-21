import {
  AGE_GROUP_LABELS,
  AGE_GROUPS,
  CATEGORY_TREE,
  type Audience,
  type CategorySeed,
} from '@mm/contracts';
import { slugify } from '@mm/utils';
import { publicEnv, previewContent } from './env';

export const site = {
  name: 'Mama & Mini',
  tagline: 'Love, Care & Everyday Joys',
  descriptor: 'For Mama, Mini and Home',
  description:
    "Shop baby care, kids' toys, home décor, kitchen gadgets and self-care for moms across Pakistan. Cash on delivery, check before you pay, easy returns.",
  url: publicEnv.NEXT_PUBLIC_SITE_URL,
  whatsappNumber: publicEnv.NEXT_PUBLIC_WHATSAPP_NUMBER,
  /** Design preview shows WhatsApp entry points (linking to /contact) before a real number exists. */
  showWhatsappPreview: !publicEnv.NEXT_PUBLIC_WHATSAPP_NUMBER && previewContent,
} as const;

export type NavCategory = {
  name: string;
  slug: string;
  href: string;
  audience: Audience | null;
  children: NavCategory[];
};

function toNav(
  nodes: CategorySeed[],
  parentPath: string,
  parentAudience: Audience | null,
): NavCategory[] {
  return nodes.map((node) => {
    const slug = slugify(node.name);
    const path = parentPath ? `${parentPath}/${slug}` : slug;
    const audience = node.audience ?? parentAudience;
    return {
      name: node.name,
      slug,
      href: `/c/${path}`,
      audience,
      children: toNav(node.children ?? [], path, audience),
    };
  });
}

/**
 * Interim navigation built from the brand-guide tree; replaced by the admin-managed tree from the
 * catalog API when that feature lands.
 */
export const NAV_CATEGORIES: NavCategory[] = toNav(CATEGORY_TREE, '', null);

export const DEAL_LINKS = [
  { label: 'Under Rs 999', href: '/collections/under-rs-999' },
  { label: 'New Arrivals', href: '/collections/new-arrivals' },
  { label: 'Bestsellers', href: '/collections/bestsellers' },
  { label: 'Bundle Offers', href: '/collections/bundle-offers' },
] as const;

export const AGE_LINKS = AGE_GROUPS.map((group) => ({
  group,
  label: AGE_GROUP_LABELS[group].label,
  range: AGE_GROUP_LABELS[group].range,
  href: `/age/${AGE_GROUP_LABELS[group].slug}`,
}));

export const HELP_LINKS = [
  { label: 'Track your order', href: '/track' },
  { label: 'Delivery', href: '/delivery' },
  { label: 'Returns', href: '/returns' },
  { label: 'Cash on Delivery', href: '/cash-on-delivery' },
  { label: 'Help & FAQ', href: '/help' },
  { label: 'Contact us', href: '/contact' },
] as const;

export const ABOUT_LINKS = [
  { label: 'About Mama & Mini', href: '/about' },
  { label: 'Privacy policy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
] as const;

export function whatsappHref(message?: string): string | null {
  if (!site.whatsappNumber) return site.showWhatsappPreview ? '/contact' : null;
  const text = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${site.whatsappNumber}${text}`;
}
