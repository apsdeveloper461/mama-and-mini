import type { StoreVariant } from '@mm/contracts';
import { describe, expect, it } from 'vitest';
import {
  initialSelection,
  missingOptions,
  priceRange,
  selectedVariant,
  valueState,
} from './variant-selection';

const variant = (
  id: string,
  optionValues: Record<string, string>,
  overrides: Partial<StoreVariant> = {},
): StoreVariant => ({
  id,
  title: Object.values(optionValues).join(' / ') || 'Default',
  optionValues,
  priceMinor: 1_299_00,
  compareAtMinor: null,
  discountPercent: null,
  inStock: true,
  fewLeft: null,
  ...overrides,
});

const options = [
  { name: 'Size', values: ['0-3M', '3-6M', '6-12M'] },
  { name: 'Colour', values: ['Mint', 'Blush'] },
];
const variants = [
  variant('a', { Size: '0-3M', Colour: 'Mint' }),
  variant('b', { Size: '0-3M', Colour: 'Blush' }, { inStock: false }),
  variant('c', { Size: '3-6M', Colour: 'Mint' }, { priceMinor: 1_499_00 }),
  // 6-12M only comes in Blush.
  variant('d', { Size: '6-12M', Colour: 'Blush' }),
];

describe('variant selection', () => {
  it('starts with nothing chosen when there is a real choice to make', () => {
    expect(initialSelection(options, variants)).toEqual({});
    expect(
      initialSelection([{ name: 'Plug', values: ['UK'] }], [variant('x', { Plug: 'UK' })]),
    ).toEqual({ Plug: 'UK' });
    expect(initialSelection([], [variant('only', {})])).toEqual({});
  });

  it('finds the variant once every option is chosen', () => {
    expect(selectedVariant(options, variants, { Size: '3-6M' })).toBeNull();
    expect(selectedVariant(options, variants, { Size: '3-6M', Colour: 'Mint' })?.id).toBe('c');
    expect(selectedVariant([], [variant('only', {})], {})?.id).toBe('only');
    expect(missingOptions(options, { Colour: 'Mint' })).toEqual(['Size']);
  });

  it('tells sold-out apart from combinations that are not made', () => {
    expect(valueState(options, variants, { Size: '0-3M' }, 'Colour', 'Blush')).toBe('sold-out');
    expect(valueState(options, variants, { Size: '0-3M' }, 'Colour', 'Mint')).toBe('available');
    expect(valueState(options, variants, { Colour: 'Mint' }, 'Size', '6-12M')).toBe('unavailable');
    expect(valueState(options, variants, {}, 'Size', '6-12M')).toBe('available');
  });

  it('reports the lowest price and whether prices differ', () => {
    expect(priceRange(variants)).toEqual({ cheapest: variants[0], varies: true });
    expect(priceRange([variants[0]!]).varies).toBe(false);
  });
});
