import { describe, expect, it } from 'vitest';
import {
  ImportFileError,
  missingRequiredColumns,
  parseCsv,
  parseMoney,
  resolveRow,
  suggestColumns,
  type ResolveContext,
} from './import-rows';

const csv = (text: string) => Buffer.from(text, 'utf8');

describe('parseCsv', () => {
  it('reads comma, semicolon and tab files with a BOM, quotes and blank lines', () => {
    const bom = String.fromCharCode(0xfeff);
    const comma = parseCsv(csv(`${bom}Item Code,Name,Price\nA-1,"Bib, soft",450\n\n`));
    expect(comma).toEqual({
      headers: ['Item Code', 'Name', 'Price'],
      rows: [{ 'Item Code': 'A-1', Name: 'Bib, soft', Price: '450' }],
    });
    expect(parseCsv(csv('SKU;Name\nB-2;Spoon')).rows).toEqual([{ SKU: 'B-2', Name: 'Spoon' }]);
    expect(parseCsv(csv('SKU\tName\nC-3\tCup')).rows).toEqual([{ SKU: 'C-3', Name: 'Cup' }]);
  });

  it('names blank and repeated headers so no column is lost', () => {
    expect(parseCsv(csv('Name,,Name\nA,B,C')).headers).toEqual(['Name', 'Column 2', 'Name (2)']);
  });

  it('explains files it cannot use', () => {
    expect(() => parseCsv(csv('SKU,Name\n'))).toThrow(ImportFileError);
    expect(() => parseCsv(csv(''))).toThrow('no header row');
  });
});

describe('suggestColumns', () => {
  it('matches common supplier header names', () => {
    const columns = suggestColumns(['Item Code', 'Product Name', 'Section', 'MRP', 'Qty', 'Notes']);
    expect(columns).toEqual({
      sku: 'Item Code',
      title: 'Product Name',
      category: 'Section',
      price: 'MRP',
      stock: 'Qty',
    });
    expect(missingRequiredColumns(columns)).toEqual([]);
    expect(missingRequiredColumns({ sku: 'Item Code' })).toEqual(['title', 'category', 'price']);
  });
});

describe('parseMoney', () => {
  it('accepts rupee amounts in the usual ways', () => {
    expect(parseMoney('Rs 1,250')).toBe(125_000);
    expect(parseMoney('PKR 999.50')).toBe(99_950);
    expect(parseMoney('450')).toBe(45_000);
    expect(parseMoney('12.345')).toBeNull();
    expect(parseMoney('free')).toBeNull();
  });
});

describe('resolveRow', () => {
  const context = (overrides: Partial<ResolveContext> = {}): ResolveContext => ({
    columns: {
      sku: 'Code',
      title: 'Name',
      category: 'Section',
      price: 'Price',
      salePrice: 'Offer',
      stock: 'Qty',
    },
    categoryFor: (name) => (name.toLowerCase() === 'home & living' ? 'cat-home' : null),
    existingSkus: new Set(['OLD-1']),
    seenSkus: new Map(),
    ...overrides,
  });
  const row = (values: Record<string, string>) => ({
    Code: 'hhc 101',
    Name: 'Linen cushion',
    Section: 'Home & Living',
    Price: 'Rs 1,999',
    Offer: '',
    Qty: '12',
    ...values,
  });

  it('turns a good row into values and says whether it creates or updates', () => {
    const ctx = context();
    expect(resolveRow(2, row({}), ctx)).toEqual({
      outcome: 'create',
      messages: [],
      values: expect.objectContaining({
        sku: 'HHC-101',
        categoryId: 'cat-home',
        priceMinor: 199_900,
        salePriceMinor: null,
        stock: 12,
      }),
    });
    expect(resolveRow(3, row({ Code: 'old-1' }), ctx).outcome).toBe('update');
  });

  it('collects every problem on a row, including repeated SKUs and unmapped categories', () => {
    const ctx = context();
    resolveRow(2, row({}), ctx);
    const result = resolveRow(
      3,
      row({ Section: 'Toys', Price: 'ask', Offer: '2500', Qty: '-1' }),
      ctx,
    );
    expect(result.outcome).toBe('error');
    expect(result.messages).toEqual([
      'SKU HHC-101 is also on row 2',
      'Choose a store category for "Toys"',
      'Price "ask" is not an amount',
      'Stock "-1" must be a whole number from 0',
    ]);
    expect(resolveRow(4, row({ Code: 'X-1', Price: '500', Offer: '600' }), ctx).messages).toEqual([
      'Sale price must be lower than the price',
    ]);
  });
});
