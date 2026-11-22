import { describePromo, type ErrorCode, type PromoStatus } from '@mm/contracts';
import { formatPKR } from '@mm/utils';
import type { promoCodes } from '../../database/schema';

/**
 * Promo rules with no database access (docs/PLAN.md §6.5), so they can be tested on their own.
 * Money is in paisa; percentage discounts round half-up to the rupee.
 */

export type PromoRow = typeof promoCodes.$inferSelect;

export type PromoTargets = {
  /** Category paths; an item counts when it is in one of them or below it. */
  include: string[];
  exclude: string[];
};

export type PromoLine = {
  lineTotalMinor: number;
  /** The item is on sale right now. */
  onSale: boolean;
  /** Paths of every category the product is in. */
  categoryPaths: string[];
};

export type PromoProblem = { code: ErrorCode; message: string };

export type PromoResult =
  { ok: true; discountMinor: number; freeDelivery: boolean } | { ok: false; problem: PromoProblem };

/** Pakistan has no daylight saving: a day starts at 00:00 +05:00. */
const PK_OFFSET = '+05:00';

export function startOfDayPK(date: string): Date {
  return new Date(`${date}T00:00:00${PK_OFFSET}`);
}

/** A code "until 30 Dec" works all of 30 Dec, so it ends at the start of 31 Dec. */
export function endOfDayPK(date: string): Date {
  return new Date(startOfDayPK(date).getTime() + 24 * 60 * 60 * 1000);
}

/** The Pakistan calendar day of an instant, as YYYY-MM-DD. */
export function dayPK(instant: Date): string {
  return new Date(instant.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** The day a stored end instant stands for (the day before it, since it's exclusive). */
export function endDayPK(endsAt: Date): string {
  return dayPK(new Date(endsAt.getTime() - 1));
}

export function promoStatus(promo: PromoRow, now: Date): PromoStatus {
  if (!promo.isActive) return 'disabled';
  if (promo.endsAt && promo.endsAt <= now) return 'expired';
  if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) return 'used_up';
  if (promo.startsAt && promo.startsAt > now) return 'scheduled';
  return 'active';
}

export function summaryOf(promo: PromoRow, targets: PromoTargets): string {
  return describePromo({
    type: promo.type,
    value: promo.value,
    maxDiscountMinor: promo.maxDiscountMinor,
    minSubtotalMinor: promo.minSubtotalMinor,
    endsOn: promo.endsAt ? endDayPK(promo.endsAt) : null,
    perCustomerLimit: promo.perCustomerLimit,
    firstOrderOnly: promo.firstOrderOnly,
    excludeSaleItems: promo.excludeSaleItems,
    categoryRule:
      targets.include.length > 0 ? 'some' : targets.exclude.length > 0 ? 'excludes' : null,
  });
}

const within = (paths: string[], targets: string[]) =>
  paths.some((path) => targets.some((target) => path === target || path.startsWith(`${target}/`)));

/** Whether a line counts towards the discount. */
export function lineQualifies(promo: PromoRow, targets: PromoTargets, line: PromoLine): boolean {
  if (promo.excludeSaleItems && line.onSale) return false;
  if (targets.include.length > 0 && !within(line.categoryPaths, targets.include)) return false;
  if (within(line.categoryPaths, targets.exclude)) return false;
  return true;
}

/** Whether the code can be used at all right now, before looking at the cart. */
export function availability(promo: PromoRow, now: Date): PromoProblem | null {
  const status = promoStatus(promo, now);
  if (status === 'disabled') return notFound(promo.code);
  if (status === 'scheduled') {
    return {
      code: 'PROMO_NOT_STARTED',
      message: `${promo.code} starts on ${dayLabel(dayPK(promo.startsAt!))}.`,
    };
  }
  if (status === 'expired') {
    return { code: 'PROMO_EXPIRED', message: `${promo.code} has ended.` };
  }
  if (status === 'used_up') {
    return {
      code: 'PROMO_USAGE_LIMIT',
      message: `${promo.code} has been used as many times as it can be.`,
    };
  }
  return null;
}

/**
 * What the code takes off this cart. `shippingMinor` is the delivery fee before the code (null
 * until a city is chosen): free delivery takes off exactly that.
 */
export function evaluatePromo(
  promo: PromoRow,
  targets: PromoTargets,
  lines: PromoLine[],
  shippingMinor: number | null,
  now: Date,
): PromoResult {
  const unavailable = availability(promo, now);
  if (unavailable) return { ok: false, problem: unavailable };

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);
  if (subtotal < promo.minSubtotalMinor) {
    return {
      ok: false,
      problem: {
        code: 'PROMO_MIN_SUBTOTAL',
        message: `Add ${formatPKR(promo.minSubtotalMinor - subtotal)} more to use ${promo.code}.`,
      },
    };
  }

  if (promo.type === 'free_shipping') {
    return { ok: true, discountMinor: shippingMinor ?? 0, freeDelivery: true };
  }

  const eligible = lines
    .filter((line) => lineQualifies(promo, targets, line))
    .reduce((sum, line) => sum + line.lineTotalMinor, 0);
  if (eligible === 0) {
    return {
      ok: false,
      problem: {
        code: 'PROMO_NOT_ELIGIBLE',
        message: promo.excludeSaleItems
          ? `${promo.code} doesn't work on the items in your cart (it isn't for sale items).`
          : `${promo.code} doesn't work on the items in your cart.`,
      },
    };
  }

  let discount: number;
  if (promo.type === 'percentage') {
    // Half-up to the whole rupee: paisa × percent / 100, then to the nearest 100 paisa.
    discount = Math.floor((eligible * promo.value + 5_000) / 10_000) * 100;
    if (promo.maxDiscountMinor !== null) discount = Math.min(discount, promo.maxDiscountMinor);
  } else {
    discount = promo.value;
  }
  return { ok: true, discountMinor: Math.min(discount, eligible), freeDelivery: false };
}

export function notFound(code: string): PromoProblem {
  return {
    code: 'PROMO_NOT_FOUND',
    message: `We don't recognise the code ${code}. Check the spelling and try again.`,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function dayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** The code an order was placed with, from its snapshot. */
export function promoCodeOf(snapshot: Record<string, unknown> | null): string | null {
  return typeof snapshot?.code === 'string' ? snapshot.code : null;
}
