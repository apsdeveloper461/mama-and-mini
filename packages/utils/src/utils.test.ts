import { describe, expect, it } from 'vitest';
import {
  discountPercent,
  formatDatePK,
  formatDateTimePK,
  formatPKR,
  formatPhonePK,
  maskPhonePK,
  minorToRupees,
  normalizePhonePK,
  rupeesToMinor,
  slugify,
  suggestEmailCorrection,
} from './index';

describe('money', () => {
  it('formats paisa as whole rupees with grouping', () => {
    expect(formatPKR(129_900)).toBe('Rs 1,299');
    expect(formatPKR(0)).toBe('Rs 0');
    expect(formatPKR(12_500_000)).toBe('Rs 125,000');
    expect(formatPKR(-45_000)).toBe('-Rs 450');
  });

  it('rounds half away from zero', () => {
    expect(minorToRupees(150)).toBe(2);
    expect(minorToRupees(149)).toBe(1);
    expect(minorToRupees(-150)).toBe(-2);
  });

  it('converts rupees to paisa', () => {
    expect(rupeesToMinor(999)).toBe(99_900);
    expect(rupeesToMinor(12.5)).toBe(1_250);
  });

  it('computes discount percentage', () => {
    expect(discountPercent(150_000, 120_000)).toBe(20);
    expect(discountPercent(100_000, 100_000)).toBe(0);
    expect(discountPercent(0, 100)).toBe(0);
  });
});

describe('phone (Pakistan)', () => {
  it.each([
    ['0300 1234567', '+923001234567'],
    ['03001234567', '+923001234567'],
    ['+92 300 1234567', '+923001234567'],
    ['923001234567', '+923001234567'],
    ['0092-300-1234567', '+923001234567'],
    ['3001234567', '+923001234567'],
  ])('normalises %s', (input, expected) => {
    expect(normalizePhonePK(input)).toBe(expected);
  });

  it.each(['042 35761234', '0300123456', '+44 7700 900123', 'abc', ''])('rejects %s', (input) => {
    expect(normalizePhonePK(input)).toBeNull();
  });

  it('formats and masks', () => {
    expect(formatPhonePK('+923001234567')).toBe('0300 1234567');
    expect(maskPhonePK('+923001234567')).toBe('0300 ***4567');
    expect(maskPhonePK('not-a-phone')).toBe('***');
  });
});

describe('slugify', () => {
  it('creates URL slugs', () => {
    expect(slugify('Toys & Games')).toBe('toys-and-games');
    expect(slugify('  Home Décor  ')).toBe('home-decor');
    expect(slugify('Eid & Ramadan, Islamic Essentials')).toBe('eid-and-ramadan-islamic-essentials');
  });
});

describe('dates (Asia/Karachi)', () => {
  it('formats in Pakistan time', () => {
    // 10:45 UTC = 15:45 PKT (UTC+5, no DST)
    expect(formatDateTimePK('2026-11-20T10:45:00Z')).toBe('20 Nov 2026, 3:45 pm');
    expect(formatDatePK('2026-11-20T20:00:00Z')).toBe('21 Nov 2026');
  });

  it('rejects invalid dates', () => {
    expect(() => formatDatePK('not a date')).toThrow(RangeError);
  });
});

describe('email typo suggestions', () => {
  it('suggests close domains', () => {
    expect(suggestEmailCorrection('ayesha@gmial.com')).toBe('ayesha@gmail.com');
    expect(suggestEmailCorrection('sana@yaho.com')).toBe('sana@yahoo.com');
  });

  it('stays quiet for correct or unknown domains', () => {
    expect(suggestEmailCorrection('ayesha@gmail.com')).toBeNull();
    expect(suggestEmailCorrection('ops@mamaandmini.pk')).toBeNull();
    expect(suggestEmailCorrection('not-an-email')).toBeNull();
  });
});
