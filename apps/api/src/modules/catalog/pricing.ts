import { sql } from 'drizzle-orm';
import { productVariants } from '../../database/schema';

type PricedVariant = {
  priceMinor: number;
  salePriceMinor: number | null;
  saleStartsAt: Date | null;
  saleEndsAt: Date | null;
};

/** A sale price counts only inside its (optional) start and end. */
export function saleIsActive(variant: PricedVariant, now: Date): boolean {
  return (
    variant.salePriceMinor !== null &&
    (variant.saleStartsAt === null || variant.saleStartsAt <= now) &&
    (variant.saleEndsAt === null || variant.saleEndsAt > now)
  );
}

/** What a customer pays for the variant right now. */
export function effectivePrice(variant: PricedVariant, now: Date): number {
  return saleIsActive(variant, now) ? variant.salePriceMinor! : variant.priceMinor;
}

/** The same rule in SQL, for filters such as "under Rs 999". */
export const saleActiveSql = sql`(${productVariants.salePriceMinor} IS NOT NULL
  AND (${productVariants.saleStartsAt} IS NULL OR ${productVariants.saleStartsAt} <= now())
  AND (${productVariants.saleEndsAt} IS NULL OR ${productVariants.saleEndsAt} > now()))`;

export const effectivePriceSql = sql<number>`(CASE WHEN ${saleActiveSql}
  THEN ${productVariants.salePriceMinor} ELSE ${productVariants.priceMinor} END)`;
