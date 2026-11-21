import { describe, expect, it } from 'vitest';
import { AGE_LINKS, NAV_CATEGORIES } from './site';

describe('storefront navigation', () => {
  it('builds category URLs from the brand-guide tree', () => {
    expect(NAV_CATEGORIES.map((c) => c.href)).toEqual([
      '/c/mini-world',
      '/c/mama-care',
      '/c/home-and-living',
      '/c/kitchen-and-dining',
      '/c/smart-gadgets',
      '/c/gifts-and-occasions',
    ]);
    const toys = NAV_CATEGORIES[0]!.children.find((c) => c.name === 'Toys & Games');
    expect(toys?.href).toBe('/c/mini-world/toys-and-games');
    expect(toys?.children[0]?.href).toBe('/c/mini-world/toys-and-games/educational-toys');
  });

  it('inherits the audience from the parent category', () => {
    const babyCare = NAV_CATEGORIES[0]!.children.find((c) => c.name === 'Baby Care');
    expect(babyCare?.audience).toBe('mini');
  });

  it('links the four shop-by-age groups', () => {
    expect(AGE_LINKS.map((a) => a.href)).toEqual([
      '/age/newborn',
      '/age/toddler',
      '/age/little-kids',
      '/age/big-kids',
    ]);
  });
});
