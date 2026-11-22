/**
 * Money is stored and computed as integer paisa ("minor units") everywhere.
 * Customers only ever see whole rupees, formatted as "Rs 1,299".
 */
const RUPEE_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** Converts paisa to whole rupees, rounding half away from zero. */
export function minorToRupees(minor: number | bigint): number {
  const value = typeof minor === 'bigint' ? Number(minor) : minor;
  if (!Number.isFinite(value)) throw new RangeError('Amount must be a finite number');
  const rupees = Math.round(Math.abs(value) / 100);
  return value < 0 ? -rupees : rupees;
}

/** Converts whole rupees (as typed by an admin) to paisa. */
export function rupeesToMinor(rupees: number): number {
  if (!Number.isFinite(rupees)) throw new RangeError('Amount must be a finite number');
  return Math.round(rupees * 100);
}

/** Formats paisa as the store's single customer-facing money format, e.g. "Rs 1,299". */
export function formatPKR(minor: number | bigint): string {
  const rupees = minorToRupees(minor);
  const sign = rupees < 0 ? '-' : '';
  return `${sign}Rs ${RUPEE_FORMAT.format(Math.abs(rupees))}`;
}

/** Whole-number percentage saved between a compare-at price and a sale price. */
export function discountPercent(compareAtMinor: number, saleMinor: number): number {
  if (compareAtMinor <= 0 || saleMinor >= compareAtMinor) return 0;
  return Math.round(((compareAtMinor - saleMinor) / compareAtMinor) * 100);
}
