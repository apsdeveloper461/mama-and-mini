import { describe, expect, it } from 'vitest';
import {
  ADMIN_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  adminPageQuerySchema,
  adminPromoInputSchema,
  describePromo,
  categoryCreateSchema,
  myReviewCreateSchema,
  pageMeta,
  pkMobileSchema,
  productInputSchema,
  problemType,
  roleHasPermission,
  sortSchema,
} from './index';

describe('role permissions (PLAN §10.4)', () => {
  it('gives the owner every permission', () => {
    expect([...ROLE_PERMISSIONS.owner].sort()).toEqual([...PERMISSIONS].sort());
  });

  it('keeps team management and global settings owner-only', () => {
    for (const role of ADMIN_ROLES.filter((r) => r !== 'owner')) {
      expect(roleHasPermission(role, 'admin_user:manage'), role).toBe(false);
      expect(roleHasPermission(role, 'settings:write'), role).toBe(false);
      expect(roleHasPermission(role, 'order:correct'), role).toBe(false);
    }
  });

  it('lets order agents work orders but not catalog or exports', () => {
    expect(roleHasPermission('order_agent', 'order:update_status')).toBe(true);
    expect(roleHasPermission('order_agent', 'customer:read_pii')).toBe(true);
    expect(roleHasPermission('order_agent', 'product:write')).toBe(false);
    expect(roleHasPermission('order_agent', 'order:export')).toBe(false);
    expect(roleHasPermission('order_agent', 'order:cancel')).toBe(false);
  });

  it('keeps viewers read-only and away from PII', () => {
    const writes = ROLE_PERMISSIONS.viewer.filter((p) => !p.endsWith(':read'));
    expect(writes).toEqual([]);
    expect(roleHasPermission('viewer', 'customer:read_pii')).toBe(false);
  });

  it('only references known permissions', () => {
    for (const role of ADMIN_ROLES) {
      for (const permission of ROLE_PERMISSIONS[role]) expect(PERMISSIONS).toContain(permission);
    }
  });
});

describe('pagination & sorting', () => {
  it('defaults and caps page size', () => {
    expect(adminPageQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
    expect(adminPageQuerySchema.safeParse({ pageSize: '500' }).success).toBe(false);
    expect(pageMeta(2, 25, 51)).toEqual({ page: 2, pageSize: 25, total: 51, totalPages: 3 });
  });

  it('parses an allowlisted sort expression', () => {
    const schema = sortSchema(['placedAt', 'total'] as const, '-placedAt');
    expect(schema.parse(undefined)).toEqual([{ field: 'placedAt', direction: 'desc' }]);
    expect(schema.parse('total,-placedAt')).toEqual([
      { field: 'total', direction: 'asc' },
      { field: 'placedAt', direction: 'desc' },
    ]);
    expect(schema.safeParse('password').success).toBe(false);
  });
});

describe('problem types', () => {
  it('builds stable problem type URLs', () => {
    expect(problemType('PROMO_MIN_SUBTOTAL')).toBe(
      'https://api.mamaandmini.pk/problems/promo-min-subtotal',
    );
  });
});

describe('catalog contracts (PLAN §8.2)', () => {
  const base = {
    title: 'Wooden stacking rainbow',
    primaryCategoryId: '0190a0d0-0000-7000-8000-000000000001',
    variants: [{ sku: 'toy-001', priceMinor: 249_900 }],
  };

  it('accepts a simple product and normalises SKUs and blank text', () => {
    const parsed = productInputSchema.parse({ ...base, shortDescription: '  ' });
    expect(parsed.variants[0]?.sku).toBe('TOY-001');
    expect(parsed.shortDescription).toBeNull();
    expect(parsed.options).toEqual([]);
  });

  it('requires every variant to pick one value per option, uniquely', () => {
    const options = [{ name: 'Size', values: ['S', 'M'] }];
    const ok = productInputSchema.safeParse({
      ...base,
      options,
      variants: [
        { sku: 'A-S', priceMinor: 100_00, optionValues: { Size: 'S' } },
        { sku: 'A-M', priceMinor: 100_00, optionValues: { Size: 'M' } },
      ],
    });
    expect(ok.success).toBe(true);

    const result = productInputSchema.safeParse({
      ...base,
      options,
      variants: [
        { sku: 'A-S', priceMinor: 100_00, optionValues: { Size: 'S' } },
        { sku: 'A-S', priceMinor: 100_00, optionValues: { Size: 'S' } },
        { sku: 'A-L', priceMinor: 100_00, optionValues: { Size: 'L' } },
      ],
    });
    const messages = result.error?.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    expect(messages).toEqual(
      expect.arrayContaining([
        'variants.1.sku: Each variant needs its own SKU',
        'variants.1.optionValues: Two variants have the same options',
        'variants.2.optionValues: Pick one value for every option',
      ]),
    );
  });

  it('keeps sale prices below the price and sale windows in order', () => {
    const result = productInputSchema.safeParse({
      ...base,
      variants: [
        {
          sku: 'X-1',
          priceMinor: 100_00,
          salePriceMinor: 120_00,
          saleStartsAt: '2026-12-10T00:00:00.000Z',
          saleEndsAt: '2026-12-01T00:00:00.000Z',
        },
      ],
    });
    expect(result.error?.issues.map((i) => i.path.join('.'))).toEqual([
      'variants.0.salePriceMinor',
      'variants.0.saleEndsAt',
    ]);
  });

  it('rejects unknown fields so prices or statuses cannot be mass-assigned', () => {
    expect(productInputSchema.safeParse({ ...base, status: 'active' }).success).toBe(false);
    expect(categoryCreateSchema.safeParse({ parentId: null, name: 'Toys', depth: 1 }).success).toBe(
      false,
    );
  });

  it('parses Pakistani mobile numbers to E.164', () => {
    expect(pkMobileSchema.parse('0300 1234567')).toBe('+923001234567');
    expect(pkMobileSchema.safeParse('12345').success).toBe(false);
  });
});

describe('review form (PLAN §5.4)', () => {
  const base = {
    orderItemId: '01a20436-b3ae-72ea-a547-3046a80c0f59',
    rating: 4,
    body: 'Smooth wood, bright colours.',
  };

  it('accepts its own output, as the storefront checks the form and then sends it on', () => {
    const once = myReviewCreateSchema.parse({ ...base, title: '' });
    expect(once.title).toBeNull();
    expect(myReviewCreateSchema.parse(once)).toEqual(once);
  });

  it('needs consent before showing photos', () => {
    const photo = 'x'.repeat(40);
    expect(myReviewCreateSchema.safeParse({ ...base, photoTokens: [photo] }).success).toBe(false);
    expect(
      myReviewCreateSchema.safeParse({ ...base, photoTokens: [photo], photoConsent: true }).success,
    ).toBe(true);
  });
});

describe('promo codes', () => {
  it('normalises the code and checks the discount for its type', () => {
    expect(
      adminPromoInputSchema.parse({ code: ' eid-15 ', type: 'fixed', value: 500_00 }).code,
    ).toBe('EID-15');
    const paths = (input: Record<string, unknown>) =>
      adminPromoInputSchema.safeParse(input).error?.issues.map((issue) => issue.path.join('.'));
    expect(paths({ code: 'X', type: 'free_shipping' })).toEqual(['code']);
    expect(paths({ code: 'HALF', type: 'percentage', value: 91 })).toEqual(['value']);
    expect(paths({ code: 'TINY', type: 'fixed', value: 50 })).toEqual(['value']);
    expect(
      paths({
        code: 'BACKWARDS',
        type: 'free_shipping',
        startsOn: '2026-12-10',
        endsOn: '2026-12-01',
      }),
    ).toEqual(['endsOn']);
    expect(
      adminPromoInputSchema.safeParse({ code: 'FREESHIP', type: 'free_shipping' }).success,
    ).toBe(true);
  });

  it('describes a code in one plain sentence', () => {
    const base = {
      maxDiscountMinor: null,
      minSubtotalMinor: 0,
      endsOn: null,
      perCustomerLimit: 1,
      firstOrderOnly: false,
      excludeSaleItems: false,
    };
    expect(
      describePromo({
        ...base,
        type: 'percentage',
        value: 10,
        maxDiscountMinor: 500_00,
        minSubtotalMinor: 2_000_00,
        endsOn: '2026-12-30',
      }),
    ).toBe(
      '10% off orders over Rs 2,000, up to Rs 500 off, one use per customer, until 30 Dec 2026',
    );
    expect(describePromo({ ...base, type: 'free_shipping', value: 0, firstOrderOnly: true })).toBe(
      'Free delivery on orders, first order only',
    );
    expect(
      describePromo({
        ...base,
        type: 'fixed',
        value: 300_00,
        excludeSaleItems: true,
        perCustomerLimit: 3,
      }),
    ).toBe('Rs 300 off orders, not on sale items, 3 uses per customer');
  });
});
