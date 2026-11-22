import {
  IMPORT_FIELDS,
  IMPORT_MAX_ROWS,
  REQUIRED_IMPORT_FIELDS,
  type ImportField,
  type ImportOutcome,
} from '@mm/contracts';
import { parse } from 'csv-parse/sync';

/** Supplier CSV handling for imports: pure functions, no database or storage. */

export class ImportFileError extends Error {}

export interface ParsedFile {
  headers: string[];
  rows: Array<Record<string, string>>;
}

/** Comma, semicolon or tab — whichever splits the header line into the most columns. */
function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const candidates = [',', ';', '\t'];
  return candidates.reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best,
  );
}

export function parseCsv(input: Buffer): ParsedFile {
  const text = input.toString('utf8');
  let records: string[][];
  try {
    records = parse(text, {
      bom: true,
      delimiter: detectDelimiter(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text),
      relax_column_count: true,
      relax_quotes: true,
      skip_empty_lines: true,
      trim: true,
    }) as string[][];
  } catch {
    throw new ImportFileError("We couldn't read this file as CSV. Export it again as CSV (UTF-8).");
  }
  const [headerRow, ...dataRows] = records;
  if (!headerRow || headerRow.every((cell) => cell === '')) {
    throw new ImportFileError('The file has no header row.');
  }
  const seen = new Map<string, number>();
  const headers = headerRow.map((raw, index) => {
    const base = raw || `Column ${index + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
  const rows = dataRows
    .filter((cells) => cells.some((cell) => cell !== ''))
    .map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ''])));
  if (rows.length === 0) throw new ImportFileError('The file has a header row but no products.');
  if (rows.length > IMPORT_MAX_ROWS) {
    throw new ImportFileError(
      `The file has ${rows.length} rows; split it into files of up to ${IMPORT_MAX_ROWS}.`,
    );
  }
  return { headers, rows };
}

const ALIASES: Record<ImportField, string[]> = {
  sku: ['sku', 'skucode', 'itemcode', 'code', 'productcode', 'articlecode', 'article', 'itemno'],
  title: ['name', 'title', 'productname', 'itemname', 'product', 'producttitle'],
  category: ['category', 'section', 'department', 'categoryname', 'maincategory'],
  price: ['price', 'retailprice', 'mrp', 'unitprice', 'rate', 'listprice'],
  salePrice: ['saleprice', 'discountprice', 'offerprice', 'specialprice', 'discountedprice'],
  stock: ['stock', 'qty', 'quantity', 'stockqty', 'onhand', 'available', 'stockquantity'],
  description: ['description', 'details', 'productdescription', 'longdescription'],
  brand: ['brand', 'brandname', 'manufacturer'],
  barcode: ['barcode', 'ean', 'upc', 'gtin'],
  weightGrams: ['weight', 'weightg', 'weightgrams', 'grams'],
};

const normalise = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Best guess of which column holds each field, from common header names. */
export function suggestColumns(headers: string[]): Partial<Record<ImportField, string>> {
  const used = new Set<string>();
  const result: Partial<Record<ImportField, string>> = {};
  for (const field of IMPORT_FIELDS) {
    const match = headers.find((h) => !used.has(h) && ALIASES[field].includes(normalise(h)));
    if (match) {
      result[field] = match;
      used.add(match);
    }
  }
  return result;
}

export function missingRequiredColumns(columns: Partial<Record<ImportField, string>>) {
  return REQUIRED_IMPORT_FIELDS.filter((field) => !columns[field]);
}

/** "Rs 1,250", "1250.50", "PKR 999" → paisa; null when it isn't an amount. */
export function parseMoney(text: string): number | null {
  const cleaned = text.replace(/(rs\.?|pkr)/gi, '').replace(/[\s,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

const SKU_PATTERN = /^[A-Z0-9][A-Z0-9._-]*$/;

/** Supplier codes often contain spaces or slashes; SKUs here use dashes instead. */
export const normaliseSku = (text: string) =>
  text
    .trim()
    .toUpperCase()
    .replace(/[\s/\\]+/g, '-');

export interface ResolvedValues {
  sku: string;
  title: string;
  categoryId: string;
  priceMinor: number;
  salePriceMinor: number | null;
  stock: number | null;
  description: string;
  brand: string | null;
  barcode: string | null;
  weightGrams: number | null;
}

export interface ResolveContext {
  columns: Partial<Record<ImportField, string>>;
  /** Store category for a supplier category name (case-insensitive), if mapped. */
  categoryFor: (sourceCategory: string) => string | null;
  existingSkus: Set<string>;
  /** SKU → first row it appeared on, filled as rows are resolved. */
  seenSkus: Map<string, number>;
}

/** Checks one row and decides what importing it would do. */
export function resolveRow(
  rowNumber: number,
  data: Record<string, string>,
  ctx: ResolveContext,
): { outcome: ImportOutcome; messages: string[]; values: ResolvedValues | null } {
  const get = (field: ImportField) => {
    const column = ctx.columns[field];
    return column ? (data[column] ?? '').trim() : '';
  };
  const messages: string[] = [];

  const sku = normaliseSku(get('sku'));
  if (!sku) messages.push('SKU is missing');
  else if (sku.length > 40 || !SKU_PATTERN.test(sku)) {
    messages.push(`SKU "${sku}" can only use letters, numbers, dots, dashes and underscores`);
  } else if (ctx.seenSkus.has(sku)) {
    messages.push(`SKU ${sku} is also on row ${ctx.seenSkus.get(sku)}`);
  }
  if (sku && !ctx.seenSkus.has(sku)) ctx.seenSkus.set(sku, rowNumber);

  const title = get('title');
  if (title.length < 3) messages.push('Product name is missing or too short');
  else if (title.length > 150) messages.push('Product name is longer than 150 characters');

  const sourceCategory = get('category');
  const categoryId = sourceCategory ? ctx.categoryFor(sourceCategory) : null;
  if (!sourceCategory) messages.push('Category is missing');
  else if (!categoryId) messages.push(`Choose a store category for "${sourceCategory}"`);

  const priceText = get('price');
  const priceMinor = priceText ? parseMoney(priceText) : null;
  if (priceMinor === null || priceMinor <= 0) {
    messages.push(priceText ? `Price "${priceText}" is not an amount` : 'Price is missing');
  } else if (priceMinor > 2_000_000_000) messages.push('Price is too large');

  const saleText = get('salePrice');
  const salePriceMinor = saleText ? parseMoney(saleText) : null;
  if (saleText && (salePriceMinor === null || salePriceMinor <= 0)) {
    messages.push(`Sale price "${saleText}" is not an amount`);
  } else if (salePriceMinor !== null && priceMinor !== null && salePriceMinor >= priceMinor) {
    messages.push('Sale price must be lower than the price');
  }

  const stockText = get('stock');
  const stock = stockText === '' ? null : Number(stockText.replace(/,/g, ''));
  if (stock !== null && (!Number.isInteger(stock) || stock < 0 || stock > 100_000)) {
    messages.push(`Stock "${stockText}" must be a whole number from 0`);
  }

  const weightText = get('weightGrams');
  const weightGrams = weightText === '' ? null : Number(weightText);
  if (
    weightGrams !== null &&
    (!Number.isInteger(weightGrams) || weightGrams < 1 || weightGrams > 100_000)
  ) {
    messages.push(`Weight "${weightText}" must be whole grams`);
  }

  const description = get('description');
  if (description.length > 10_000) messages.push('Description is longer than 10,000 characters');
  const brand = get('brand');
  if (brand.length > 60) messages.push('Brand is longer than 60 characters');
  const barcode = get('barcode');
  if (barcode.length > 64) messages.push('Barcode is longer than 64 characters');

  if (messages.length > 0) return { outcome: 'error', messages, values: null };
  return {
    outcome: ctx.existingSkus.has(sku) ? 'update' : 'create',
    messages: [],
    values: {
      sku,
      title,
      categoryId: categoryId!,
      priceMinor: priceMinor!,
      salePriceMinor,
      stock,
      description,
      brand: brand || null,
      barcode: barcode || null,
      weightGrams,
    },
  };
}
