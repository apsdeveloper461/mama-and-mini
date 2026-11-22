import { TRUST_CLAIMS as CLAIM_TEXT, TRUST_CLAIM_KEYS, type TrustClaimKey } from '@mm/contracts';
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

export type { TrustClaimKey };

export type TrustClaim = {
  key: TrustClaimKey;
  title: string;
  detail: string;
  href: string;
  icon: LucideIcon;
};

const ICONS: Record<TrustClaimKey, LucideIcon> = {
  cashOnDelivery: Banknote,
  openAndCheck: PackageOpen,
  easyReturns: RotateCcw,
  nationwideDelivery: Truck,
  whatsappSupport: MessageCircle,
  customerPhotos: Camera,
};

/** The six brand-guide trust points, in the guide's order. Each links to the policy that backs it. */
export const TRUST_CLAIMS: TrustClaim[] = TRUST_CLAIM_KEYS.map((key) => ({
  key,
  title: CLAIM_TEXT[key].title,
  detail: CLAIM_TEXT[key].detail,
  href: CLAIM_TEXT[key].href,
  icon: ICONS[key],
}));

/**
 * Claims are shown only once the business confirms them in the admin (docs/PLAN.md C10); the API
 * sends just the confirmed keys. The design preview shows all of them.
 */
export function enabledTrustClaims(confirmed: readonly TrustClaimKey[]): TrustClaim[] {
  return TRUST_CLAIMS.filter((claim) => previewContent || confirmed.includes(claim.key));
}
