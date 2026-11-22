import {
  AGE_GROUP_LABELS,
  PRICE_RANGES,
  STORE_SORTS,
  ageGroupFromSlug,
  type AgeGroup,
  type StoreSort,
} from '@mm/contracts';
import { formatPKR } from '@mm/utils';

/**
 * Listing state lives in the URL (docs/PLAN.md §5.4): shareable, back/forward-friendly and
 * server-rendered. `?age=toddler,little-kids&price=0-999&stock=1&sale=1&sort=price_asc&page=2`.
 * Anything unrecognised is dropped rather than sent on to the API.
 */
export type ListingState = {
  ages: AgeGroup[];
  /** Whole rupees, inclusive. */
  price: { min: number | null; max: number | null } | null;
  inStock: boolean;
  onSale: boolean;
  sort: StoreSort | null;
  page: number;
  /** Narrowing to a category on pages that aren't a category (search, deals, shop by age). */
  category: string | null;
  q: string | null;
};

/** What the page itself is about; never shown as a removable filter. */
export type ListingScope = {
  category?: string;
  collection?: string;
  age?: AgeGroup;
  search?: boolean;
};

export type SearchParams = Record<string, string | string[] | undefined>;

const MAX_PAGE = 500;
const CATEGORY_PATH = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*){0,2}$/;

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

function readPrice(raw: string): ListingState['price'] {
  const match = /^(\d{1,7})?-(\d{1,7})?$/.exec(raw);
  if (!match || (!match[1] && !match[2])) return null;
  const min = match[1] ? Number(match[1]) : null;
  const max = match[2] ? Number(match[2]) : null;
  if (min !== null && max !== null && min > max) return null;
  return { min, max };
}

export function readListingState(params: SearchParams, scope: ListingScope = {}): ListingState {
  const ages = first(params.age)
    .split(',')
    .map((slug) => ageGroupFromSlug(slug.trim()))
    .filter((age): age is AgeGroup => age !== null);
  const sort = first(params.sort) as StoreSort;
  const page = Number(first(params.page));
  const category = first(params.category).toLowerCase();
  const q = first(params.q).slice(0, 100);
  return {
    ages: scope.age ? [] : [...new Set(ages)],
    price: readPrice(first(params.price)),
    inStock: first(params.stock) === '1',
    onSale: first(params.sale) === '1',
    sort: STORE_SORTS.includes(sort) && (sort !== 'relevance' || scope.search) ? sort : null,
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1,
    category: !scope.category && CATEGORY_PATH.test(category) ? category : null,
    q: scope.search && q ? q : null,
  };
}

/** The query string for GET /v1/store/products. */
export function apiQuery(scope: ListingScope, state: ListingState, pageSize?: number): string {
  const query = new URLSearchParams();
  const category = scope.category ?? state.category;
  if (category) query.set('category', category);
  if (scope.collection) query.set('collection', scope.collection);
  if (state.q) query.set('q', state.q);
  const ages = scope.age ? [scope.age] : state.ages;
  if (ages.length > 0) query.set('age', ages.join(','));
  if (state.price?.min !== null && state.price?.min !== undefined) {
    query.set('priceMin', String(state.price.min));
  }
  if (state.price?.max !== null && state.price?.max !== undefined) {
    query.set('priceMax', String(state.price.max));
  }
  if (state.inStock) query.set('inStock', 'true');
  if (state.onSale) query.set('onSale', 'true');
  if (state.sort) query.set('sort', state.sort);
  if (state.page > 1) query.set('page', String(state.page));
  if (pageSize) query.set('pageSize', String(pageSize));
  return query.toString();
}

/** The page's own address for a state; any change other than the page number starts at page 1. */
export function listingHref(
  basePath: string,
  state: ListingState,
  changes: Partial<ListingState> = {},
): string {
  const next = { ...state, ...changes };
  if (!('page' in changes)) next.page = 1;
  const query = new URLSearchParams();
  if (next.q) query.set('q', next.q);
  if (next.category) query.set('category', next.category);
  if (next.ages.length > 0) {
    query.set('age', next.ages.map((age) => AGE_GROUP_LABELS[age].slug).join(','));
  }
  if (next.price) query.set('price', `${next.price.min ?? ''}-${next.price.max ?? ''}`);
  if (next.inStock) query.set('stock', '1');
  if (next.onSale) query.set('sale', '1');
  if (next.sort) query.set('sort', next.sort);
  if (next.page > 1) query.set('page', String(next.page));
  const search = query.toString();
  return search ? `${basePath}?${search}` : basePath;
}

export function priceLabel(price: NonNullable<ListingState['price']>): string {
  const preset = PRICE_RANGES.find((range) => range.min === price.min && range.max === price.max);
  if (preset) return preset.label;
  if (price.min !== null && price.max !== null) {
    return `${formatPKR(price.min * 100)} – ${formatPKR(price.max * 100)}`;
  }
  return price.min !== null
    ? `${formatPKR(price.min * 100)} and above`
    : `Up to ${formatPKR(price.max! * 100)}`;
}

/** Filters the shopper chose (not the page's own scope or sort), each with a link that removes it. */
export function activeFilters(
  basePath: string,
  state: ListingState,
  categoryName?: (path: string) => string | undefined,
): Array<{ key: string; label: string; href: string }> {
  const chips: Array<{ key: string; label: string; href: string }> = [];
  if (state.category) {
    chips.push({
      key: 'category',
      label: categoryName?.(state.category) ?? state.category,
      href: listingHref(basePath, state, { category: null }),
    });
  }
  for (const age of state.ages) {
    chips.push({
      key: `age:${age}`,
      label: AGE_GROUP_LABELS[age].label,
      href: listingHref(basePath, state, { ages: state.ages.filter((a) => a !== age) }),
    });
  }
  if (state.price) {
    chips.push({
      key: 'price',
      label: priceLabel(state.price),
      href: listingHref(basePath, state, { price: null }),
    });
  }
  if (state.inStock) {
    chips.push({
      key: 'stock',
      label: 'In stock',
      href: listingHref(basePath, state, { inStock: false }),
    });
  }
  if (state.onSale) {
    chips.push({
      key: 'sale',
      label: 'On sale',
      href: listingHref(basePath, state, { onSale: false }),
    });
  }
  return chips;
}

/** Everything cleared except a search term, which is what the page is about. */
export function clearedHref(basePath: string, state: ListingState): string {
  return listingHref(basePath, {
    ages: [],
    price: null,
    inStock: false,
    onSale: false,
    sort: state.sort,
    page: 1,
    category: null,
    q: state.q,
  });
}
