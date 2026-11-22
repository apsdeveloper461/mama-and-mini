import { describe, expect, it } from 'vitest';
import { BOM, toCsv } from './csv';

describe('toCsv', () => {
  it('quotes separators and quotes, and writes a BOM with CRLF lines', () => {
    expect(
      toCsv(
        ['Name', 'Note'],
        [
          ['Bib, "soft"', 'line one\nline two'],
          [3, null],
        ],
      ),
    ).toBe(BOM + 'Name,Note\r\n"Bib, ""soft""","line one\nline two"\r\n3,\r\n');
  });

  it('neutralises cells that a spreadsheet would run as formulas', () => {
    const csv = toCsv(
      ['Value'],
      [['=HYPERLINK("http://evil")'], ['+1'], ['-2'], ['@SUM(A1)'], [-5]],
    );
    expect(csv.split('\r\n').slice(1, 6)).toEqual([
      `"'=HYPERLINK(""http://evil"")"`,
      "'+1",
      "'-2",
      "'@SUM(A1)",
      '-5',
    ]);
  });
});
