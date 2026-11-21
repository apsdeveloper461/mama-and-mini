import { describe, expect, it } from 'vitest';
import { NAV_ITEMS, findNavItem } from './navigation';

describe('admin navigation', () => {
  it('has unique routes', () => {
    const hrefs = NAV_ITEMS.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it('resolves the current section including nested pages', () => {
    expect(findNavItem('/')?.label).toBe('Overview');
    expect(findNavItem('/orders/MM-10001')?.label).toBe('Orders');
    expect(findNavItem('/promo-codes')?.label).toBe('Promo codes');
    expect(findNavItem('/nope')).toBeUndefined();
  });
});
