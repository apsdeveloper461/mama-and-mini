import { describe, expect, it } from 'vitest';
import { toStoreCard, toStoreImage } from './store-cards';

const now = new Date('2026-11-22T12:00:00Z');
const product = {
  id: '01a1ff64-a726-76f4-bfff-dd1dcbcd0c05',
  slug: 'muslin-swaddle',
  title: 'Muslin swaddle',
  isPopular: true,
  publishedAt: new Date('2026-11-10T00:00:00Z'),
};
const variant = (overrides: Record<string, unknown> = {}) => ({
  priceMinor: 1_450_00,
  salePriceMinor: null,
  saleStartsAt: null,
  saleEndsAt: null,
  stockOnHand: 3,
  ...overrides,
});

describe('toStoreCard', () => {
  it('shows the cheapest current price and its regular price when that is a sale', () => {
    const card = toStoreCard(
      product,
      [variant({ priceMinor: 1_600_00 }), variant({ salePriceMinor: 1_160_00 })],
      null,
      now,
    );
    expect(card).toMatchObject({
      priceMinor: 1_160_00,
      compareAtMinor: 1_450_00,
      discountPercent: 20,
      inStock: true,
      isNew: true,
      isBestseller: true,
      hasOptions: true,
    });
  });

  it('ignores sales outside their dates and reports stock honestly', () => {
    const card = toStoreCard(
      { ...product, publishedAt: new Date('2026-09-01T00:00:00Z') },
      [
        variant({
          salePriceMinor: 999_00,
          saleStartsAt: new Date('2026-12-01T00:00:00Z'),
          stockOnHand: 0,
        }),
      ],
      null,
      now,
    );
    expect(card).toMatchObject({
      priceMinor: 1_450_00,
      compareAtMinor: null,
      discountPercent: null,
      inStock: false,
      isNew: false,
    });
  });

  it('has no card without a sellable variant', () => {
    expect(toStoreCard(product, [], null, now)).toBeNull();
  });
});

describe('toStoreImage', () => {
  it('offers every rendition and a mid-size fallback', () => {
    const image = toStoreImage(
      {
        altText: 'Swaddle',
        width: 1200,
        height: 900,
        renditions: [
          { width: 960, key: 'p/a-960.webp', format: 'webp' },
          { width: 320, key: 'p/a-320.webp', format: 'webp' },
          { width: 640, key: 'p/a-640.webp', format: 'webp' },
        ],
      },
      (key) => `https://cdn.test/${key}`,
    );
    expect(image).toEqual({
      url: 'https://cdn.test/p/a-640.webp',
      alt: 'Swaddle',
      width: 1200,
      height: 900,
      srcSet: [
        { width: 320, url: 'https://cdn.test/p/a-320.webp' },
        { width: 640, url: 'https://cdn.test/p/a-640.webp' },
        { width: 960, url: 'https://cdn.test/p/a-960.webp' },
      ],
    });
  });
});
