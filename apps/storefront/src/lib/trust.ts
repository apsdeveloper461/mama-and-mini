import {
  Banknote,
  Camera,
  MessageCircle,
  PackageOpen,
  RotateCcw,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import { previewContent } from './env';

export type TrustClaimKey =
  | 'cashOnDelivery'
  | 'openAndCheck'
  | 'easyReturns'
  | 'nationwideDelivery'
  | 'whatsappSupport'
  | 'customerPhotos';

export type TrustClaim = {
  key: TrustClaimKey;
  title: string;
  detail: string;
  href: string;
  icon: LucideIcon;
};

/** The six brand-guide trust points, in the guide's order. Each links to the policy that backs it. */
export const TRUST_CLAIMS: TrustClaim[] = [
  {
    key: 'cashOnDelivery',
    title: 'Cash on Delivery',
    detail: 'Pay when it arrives',
    href: '/cash-on-delivery',
    icon: Banknote,
  },
  {
    key: 'openAndCheck',
    title: 'Open & check',
    detail: 'Before you pay',
    href: '/cash-on-delivery#open-and-check',
    icon: PackageOpen,
  },
  {
    key: 'easyReturns',
    title: '7-day easy returns',
    detail: "If it's not right",
    href: '/returns',
    icon: RotateCcw,
  },
  {
    key: 'nationwideDelivery',
    title: 'Nationwide delivery',
    detail: 'Across Pakistan',
    href: '/delivery',
    icon: Truck,
  },
  {
    key: 'whatsappSupport',
    title: 'WhatsApp support',
    detail: 'Real people, quick replies',
    href: '/contact',
    icon: MessageCircle,
  },
  {
    key: 'customerPhotos',
    title: 'Real customer photos',
    detail: 'In our reviews',
    href: '/#reviews',
    icon: Camera,
  },
];

/**
 * Claims are shown only once the business confirms them operationally (docs/PLAN.md C10) — they
 * come from the `trust.claims` setting when the settings API lands. Until then only the design
 * preview shows them.
 */
export function enabledTrustClaims(
  enabled: Partial<Record<TrustClaimKey, boolean>> = {},
): TrustClaim[] {
  return TRUST_CLAIMS.filter((claim) => previewContent || enabled[claim.key] === true);
}
