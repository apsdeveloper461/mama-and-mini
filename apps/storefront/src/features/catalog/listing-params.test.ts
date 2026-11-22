import { describe, expect, it } from 'vitest';
import {
  activeFilters,
  apiQuery,
  clearedHref,
  listingHref,
  priceLabel,
  readListingState,
} from './listing-params';

describe('listing URL state', () => {
  it('reads filters from the address and drops anything unrecognised', () => {
    const state = readListingState({
      age: 'toddler,little-kids,teen,toddler',
      price: '0-999',
      stock: '1',
      sale: 'yes',
      sort: 'price_asc',
      page: '3',
      utm_source: 'instagram',
    });
    expect(state).toEqual({
      ages: ['toddler', 'little_kids'],
      price: { min: 0, max: 999 },
      inStock: true,
      onSale: false,
      sort: 'price_asc',
      page: 3,
      category: null,
      q: null,
    });
    expect(readListingState({ price: '900-100', page: '-2', sort: 'relevance' })).toMatchObject({
      price: null,
      page: 1,
      sort: null,
    });
    expect(readListingState({ category: '../admin' }).category).toBeNull();
  });

  it("keeps the page's own scope out of the filters", () => {
    expect(readListingState({ age: 'newborn' }, { age: 'toddler' }).ages).toEqual([]);
    expect(readListingState({ category: 'mini-world' }, { category: 'home' }).category).toBeNull();
    expect(readListingState({ q: 'rattle', sort: 'relevance' }, { search: true })).toMatchObject({
      q: 'rattle',
      sort: 'relevance',
    });
    expect(readListingState({ q: 'rattle' }).q).toBeNull();
  });

  it('builds the API query including the page scope', () => {
    const state = readListingState({ price: '1000-', stock: '1', page: '2' });
    expect(apiQuery({ category: 'mini-world' }, state)).toBe(
      'category=mini-world&priceMin=1000&inStock=true&page=2',
    );
    expect(apiQuery({ age: 'little_kids' }, readListingState({}), 1)).toBe(
      'age=little_kids&pageSize=1',
    );
  });

  it('links to a changed state, starting again at page 1', () => {
    const state = readListingState({ age: 'toddler', page: '4' });
    expect(listingHref('/c/mini-world', state, { onSale: true })).toBe(
      '/c/mini-world?age=toddler&sale=1',
    );
    expect(listingHref('/c/mini-world', state, { page: 5 })).toBe(
      '/c/mini-world?age=toddler&page=5',
    );
    expect(listingHref('/c/mini-world', readListingState({}))).toBe('/c/mini-world');
  });

  it('lists removable filter chips and a clear-all link that keeps the search', () => {
    const state = readListingState(
      { q: 'bottle', age: 'newborn', price: '500-1500', category: 'mini-world', sort: 'newest' },
      { search: true },
    );
    const chips = activeFilters('/search', state, (path) =>
      path === 'mini-world' ? 'Mini World' : undefined,
    );
    expect(chips.map((chip) => chip.label)).toEqual(['Mini World', 'Newborn', 'Rs 500 – Rs 1,500']);
    expect(chips[1]!.href).toBe('/search?q=bottle&category=mini-world&price=500-1500&sort=newest');
    expect(clearedHref('/search', state)).toBe('/search?q=bottle&sort=newest');
  });

  it('names price ranges', () => {
    expect(priceLabel({ min: 0, max: 999 })).toBe('Under Rs 999');
    expect(priceLabel({ min: 2000, max: null })).toBe('Rs 2,000 and above');
    expect(priceLabel({ min: null, max: 700 })).toBe('Up to Rs 700');
  });
});
