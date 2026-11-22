import type { StoreProductDetail, StoreVariant } from '@mm/contracts';

export type Selection = Record<string, string>;
type Options = StoreProductDetail['options'];

/**
 * The starting choice: a product with one variant is already chosen; otherwise only options with a
 * single value are filled in, so shoppers pick sizes and colours themselves (docs/PLAN.md §5.4).
 */
export function initialSelection(options: Options, variants: StoreVariant[]): Selection {
  if (variants.length === 1) return { ...variants[0]!.optionValues };
  const selection: Selection = {};
  for (const option of options) {
    if (option.values.length === 1) selection[option.name] = option.values[0]!;
  }
  return selection;
}

/** The variant matching every option, once every option is chosen. */
export function selectedVariant(
  options: Options,
  variants: StoreVariant[],
  selection: Selection,
): StoreVariant | null {
  if (variants.length === 1) return variants[0]!;
  if (options.some((option) => !selection[option.name])) return null;
  return (
    variants.find((variant) =>
      options.every((option) => variant.optionValues[option.name] === selection[option.name]),
    ) ?? null
  );
}

export type ValueState = 'available' | 'sold-out' | 'unavailable';

/**
 * Whether choosing this value (keeping the other choices) leads to something buyable: sold out
 * means it exists but has no stock; unavailable means that combination isn't made at all.
 */
export function valueState(
  options: Options,
  variants: StoreVariant[],
  selection: Selection,
  optionName: string,
  value: string,
): ValueState {
  const others = options.filter((option) => option.name !== optionName && selection[option.name]);
  const matches = variants.filter(
    (variant) =>
      variant.optionValues[optionName] === value &&
      others.every((option) => variant.optionValues[option.name] === selection[option.name]),
  );
  if (matches.length === 0) return 'unavailable';
  return matches.some((variant) => variant.inStock) ? 'available' : 'sold-out';
}

/** Options still to choose, for "Choose a size first". */
export function missingOptions(options: Options, selection: Selection): string[] {
  return options.filter((option) => !selection[option.name]).map((option) => option.name);
}

/** The lowest current price and whether it is the same for every variant ("From Rs 1,200"). */
export function priceRange(variants: StoreVariant[]) {
  const cheapest = variants.reduce((best, variant) =>
    variant.priceMinor < best.priceMinor ? variant : best,
  );
  return { cheapest, varies: variants.some((v) => v.priceMinor !== cheapest.priceMinor) };
}
