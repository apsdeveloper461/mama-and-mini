/**
 * CSV for staff exports, opened in Excel or Google Sheets (docs/PLAN.md §10.6). Cells that start
 * with = + - @ or a tab/carriage return are prefixed with an apostrophe so a product name or note
 * can never run as a spreadsheet formula ("CSV injection").
 */
const FORMULA_START = /^[=+\-@\t\r]/;

/** Byte-order mark: tells Excel the file is UTF-8. */
export const BOM = String.fromCharCode(0xfeff);

function cell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A UTF-8 CSV with a BOM (so Excel shows Urdu and "Rs" correctly) and CRLF line endings. */
export function toCsv(
  header: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): string {
  const lines = [header, ...rows].map((row) => row.map(cell).join(','));
  return `${BOM}${lines.join('\r\n')}\r\n`;
}
