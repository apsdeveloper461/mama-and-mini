import {
  PRODUCT_VARIANTS_MAX,
  type AdminProduct,
  type AgeGroup,
  type ProductInput,
} from '@mm/contracts';
import { slugify } from '@mm/utils';

/**
 * Editor state for a product: what the form fields hold (strings for numbers and rupees) and how it
 * turns into the API's ProductInput. Pure, so it is unit-tested without a browser.
 */

export type OptionDraft = { key: string; name: string; values: string };

export type VariantDraft = {
  key: string;
  id?: string;
  sku: string;
  optionValues: Record<string, string>;
  price: string;
  salePrice: string;
  saleStartsAt: string;
  saleEndsAt: string;
  /** Opening stock, for variants that don't exist yet. */
  initialStock: string;
  /** Current stock of a saved variant (changed only through Inventory). */
  stockOnHand: number | null;
  lowStockThreshold: string;
  weightGrams: string;
  barcode: string;
  isActive: boolean;
};

export type ProductDraft = {
  title: string;
  slug: string;
  slugTouched: boolean;
  brand: string;
  shortDescription: string;
  description: string;
  primaryCategoryId: string;
  categoryIds: string[];
  ageGroups: AgeGroup[];
  tags: string;
  isFeatured: boolean;
  isPopular: boolean;
  isStaffPick: boolean;
  seoTitle: string;
  seoDescription: string;
  hasOptions: boolean;
  options: OptionDraft[];
  variants: VariantDraft[];
};

let keySeed = 0;
export const newKey = () => `k${(keySeed += 1)}`;

/** Paisa → the rupee string shown in a field ("2499" or "2499.5"). */
export function rupeesText(minor: number | null | undefined): string {
  if (minor == null) return '';
  return String(minor / 100);
}

/** A rupee field → paisa; undefined when empty or not a number (validation explains why). */
export function toMinor(text: string): number | undefined {
  const cleaned = text.replace(/[,\s]/g, '').replace(/^rs\.?/i, '');
  if (cleaned === '') return undefined;
  const value = Number(cleaned);
  return Number.isFinite(value) ? Math.round(value * 100) : Number.NaN;
}

const toInt = (text: string): number | undefined => {
  if (text.trim() === '') return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? Math.trunc(value) : Number.NaN;
};

/** ISO instant → value for <input type="datetime-local"> in the browser's time zone. */
export function localDateTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const isoFromLocal = (value: string) => (value ? new Date(value).toISOString() : null);

export function emptyVariant(overrides: Partial<VariantDraft> = {}): VariantDraft {
  return {
    key: newKey(),
    sku: '',
    optionValues: {},
    price: '',
    salePrice: '',
    saleStartsAt: '',
    saleEndsAt: '',
    initialStock: '0',
    stockOnHand: null,
    lowStockThreshold: '3',
    weightGrams: '',
    barcode: '',
    isActive: true,
    ...overrides,
  };
}

export function emptyDraft(): ProductDraft {
  return {
    title: '',
    slug: '',
    slugTouched: false,
    brand: '',
    shortDescription: '',
    description: '',
    primaryCategoryId: '',
    categoryIds: [],
    ageGroups: [],
    tags: '',
    isFeatured: false,
    isPopular: false,
    isStaffPick: false,
    seoTitle: '',
    seoDescription: '',
    hasOptions: false,
    options: [],
    variants: [emptyVariant()],
  };
}

export function draftFromProduct(product: AdminProduct): ProductDraft {
  return {
    title: product.title,
    slug: product.slug,
    slugTouched: true,
    brand: product.brand ?? '',
    shortDescription: product.shortDescription ?? '',
    description: product.description,
    primaryCategoryId: product.primaryCategoryId ?? '',
    categoryIds: product.categoryIds,
    ageGroups: product.ageGroups,
    tags: product.tags.join(', '),
    isFeatured: product.isFeatured,
    isPopular: product.isPopular,
    isStaffPick: product.isStaffPick,
    seoTitle: product.seoTitle ?? '',
    seoDescription: product.seoDescription ?? '',
    hasOptions: product.options.length > 0,
    options: product.options.map((o) => ({
      key: newKey(),
      name: o.name,
      values: o.values.join(', '),
    })),
    variants: product.variants.map((v) =>
      emptyVariant({
        id: v.id,
        sku: v.sku,
        optionValues: v.optionValues,
        price: rupeesText(v.priceMinor),
        salePrice: rupeesText(v.salePriceMinor),
        saleStartsAt: localDateTime(v.saleStartsAt),
        saleEndsAt: localDateTime(v.saleEndsAt),
        initialStock: '',
        stockOnHand: v.stockOnHand,
        lowStockThreshold: String(v.lowStockThreshold),
        weightGrams: v.weightGrams === null ? '' : String(v.weightGrams),
        barcode: v.barcode ?? '',
        isActive: v.isActive,
      }),
    ),
  };
}

/** Options as the API sees them: trimmed names, comma-separated values, empty ones dropped. */
export function parseOptions(options: OptionDraft[]): Array<{ name: string; values: string[] }> {
  return options
    .map((option) => ({
      name: option.name.trim(),
      values: [
        ...new Set(
          option.values
            .split(',')
            .map((value) => value.trim())
            .filter(Boolean),
        ),
      ],
    }))
    .filter((option) => option.name && option.values.length > 0);
}

/** Every combination of option values, in option order. */
export function combinations(
  options: Array<{ name: string; values: string[] }>,
): Array<Record<string, string>> {
  return options.reduce<Array<Record<string, string>>>(
    (acc, option) =>
      acc.flatMap((combo) => option.values.map((value) => ({ ...combo, [option.name]: value }))),
    [{}],
  );
}

const skuPart = (value: string) =>
  slugify(value).toUpperCase().replace(/-/g, '').slice(0, 6) || 'X';

/**
 * Variants for the current options: existing variants whose values still match are kept as they
 * are; new combinations copy the first variant's price and get a suggested SKU.
 */
export function syncVariants(draft: ProductDraft): { variants: VariantDraft[]; tooMany: boolean } {
  const options = parseOptions(draft.options);
  const combos = combinations(options);
  if (combos.length > PRODUCT_VARIANTS_MAX) return { variants: draft.variants, tooMany: true };

  const template = draft.variants[0];
  const base =
    template?.sku.split('-')[0] ||
    slugify(draft.title).toUpperCase().replace(/-/g, '').slice(0, 8) ||
    'SKU';
  const matches = (variant: VariantDraft, combo: Record<string, string>) =>
    Object.keys(combo).length === Object.keys(variant.optionValues).length &&
    Object.entries(combo).every(([name, value]) => variant.optionValues[name] === value);

  const suggestedSku = (combo: Record<string, string>) =>
    [base, ...Object.values(combo).map(skuPart)].join('-');
  // A variant saved before options existed becomes the first new combination (keeping its stock).
  const unassigned = draft.variants.filter((v) => Object.keys(v.optionValues).length === 0);
  const variants = combos.map((combo) => {
    const existing = draft.variants.find((variant) => matches(variant, combo));
    if (existing) return existing;
    const carried = unassigned.shift();
    if (carried)
      return { ...carried, optionValues: combo, sku: carried.sku || suggestedSku(combo) };
    return emptyVariant({
      optionValues: combo,
      sku: suggestedSku(combo),
      price: template?.price ?? '',
      salePrice: template?.salePrice ?? '',
      lowStockThreshold: template?.lowStockThreshold ?? '3',
    });
  });
  return { variants, tooMany: false };
}

/** The slug the product will get: typed, or derived from the title for new products. */
export function effectiveSlug(draft: ProductDraft): string {
  return draft.slugTouched ? draft.slug : slugify(draft.title).slice(0, 70).replace(/-+$/, '');
}

export function toInput(draft: ProductDraft, isNew: boolean): ProductInput {
  const options = draft.hasOptions ? parseOptions(draft.options) : [];
  const variants = draft.hasOptions ? draft.variants : draft.variants.slice(0, 1);
  const slug = effectiveSlug(draft);
  return {
    title: draft.title,
    ...(slug && (draft.slugTouched || isNew) ? { slug } : {}),
    brand: draft.brand,
    shortDescription: draft.shortDescription,
    description: draft.description,
    primaryCategoryId: draft.primaryCategoryId,
    categoryIds: draft.categoryIds.filter((id) => id !== draft.primaryCategoryId),
    ageGroups: draft.ageGroups,
    tags: draft.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    isFeatured: draft.isFeatured,
    isPopular: draft.isPopular,
    isStaffPick: draft.isStaffPick,
    seoTitle: draft.seoTitle,
    seoDescription: draft.seoDescription,
    options,
    variants: variants.map((variant) => ({
      ...(variant.id ? { id: variant.id } : {}),
      sku: variant.sku,
      optionValues: draft.hasOptions ? variant.optionValues : {},
      priceMinor: toMinor(variant.price) as number,
      salePriceMinor: toMinor(variant.salePrice) ?? null,
      saleStartsAt: isoFromLocal(variant.saleStartsAt),
      saleEndsAt: isoFromLocal(variant.saleEndsAt),
      ...(variant.id ? {} : { initialStock: toInt(variant.initialStock) ?? 0 }),
      lowStockThreshold: toInt(variant.lowStockThreshold) ?? 3,
      weightGrams: toInt(variant.weightGrams) ?? null,
      barcode: variant.barcode,
      isActive: variant.isActive,
    })),
  };
}

/** Friendlier wording for the few generic messages schema validation can produce. */
export function friendlyMessage(path: string, message: string): string {
  if (!message.startsWith('Invalid input: expected number')) return message;
  if (path.endsWith('priceMinor')) return 'Enter a price in rupees';
  if (path.endsWith('salePriceMinor')) return 'Enter the sale price in rupees, or leave it empty';
  return 'Enter a whole number';
}
