import { describe, expect, it } from 'vitest';
import {
  combinations,
  emptyDraft,
  emptyVariant,
  effectiveSlug,
  syncVariants,
  toInput,
  toMinor,
} from './product-draft';

describe('product draft', () => {
  it('converts rupee text to paisa', () => {
    expect(toMinor('2,499')).toBe(249_900);
    expect(toMinor('Rs 99.5')).toBe(9_950);
    expect(toMinor('')).toBeUndefined();
    expect(toMinor('abc')).toBeNaN();
  });

  it('builds every option combination in order', () => {
    expect(
      combinations([
        { name: 'Size', values: ['S', 'M'] },
        { name: 'Colour', values: ['Mint'] },
      ]),
    ).toEqual([
      { Size: 'S', Colour: 'Mint' },
      { Size: 'M', Colour: 'Mint' },
    ]);
  });

  it('keeps matching variants and adds new combinations with the first price', () => {
    const draft = {
      ...emptyDraft(),
      title: 'Cotton romper',
      hasOptions: true,
      options: [{ key: 'a', name: 'Size', values: 'S, M, M' }],
      variants: [
        emptyVariant({ id: 'v1', sku: 'ROMP-S', optionValues: { Size: 'S' }, price: '1299' }),
      ],
    };
    const { variants, tooMany } = syncVariants(draft);
    expect(tooMany).toBe(false);
    expect(variants.map((v) => [v.id, v.sku, v.price])).toEqual([
      ['v1', 'ROMP-S', '1299'],
      [undefined, 'ROMP-M', '1299'],
    ]);
  });

  it('turns the draft into API input, single-variant products without options', () => {
    const draft = {
      ...emptyDraft(),
      title: 'Glass Spice Jars (Set of 6)',
      primaryCategoryId: 'c1',
      categoryIds: ['c1', 'c2'],
      tags: 'kitchen, storage, ',
      variants: [emptyVariant({ sku: 'jar-6', price: '1850', initialStock: '7' })],
    };
    expect(effectiveSlug(draft)).toBe('glass-spice-jars-set-of-6');
    const input = toInput(draft, true);
    expect(input).toMatchObject({
      slug: 'glass-spice-jars-set-of-6',
      categoryIds: ['c2'],
      tags: ['kitchen', 'storage'],
      options: [],
      variants: [{ sku: 'jar-6', priceMinor: 185_000, initialStock: 7, optionValues: {} }],
    });
  });
});

describe('switching a single-variant product to options', () => {
  it('keeps the saved variant as the first combination', () => {
    const draft = {
      ...emptyDraft(),
      title: 'Bib',
      hasOptions: true,
      options: [{ key: 'a', name: 'Colour', values: 'Blush, Mint' }],
      variants: [emptyVariant({ id: 'v1', sku: 'BIB', price: '450', stockOnHand: 9 })],
    };
    const { variants } = syncVariants(draft);
    expect(variants.map((v) => [v.id, v.optionValues, v.stockOnHand])).toEqual([
      ['v1', { Colour: 'Blush' }, 9],
      [undefined, { Colour: 'Mint' }, null],
    ]);
  });
});
