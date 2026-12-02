import { describe, expect, it } from 'vitest';
import {
  brand,
  contrastPairs,
  contrastRatio,
  palette,
  resolveColor,
  semanticColors,
} from './index';

describe('contrast helper', () => {
  it('matches known WCAG reference values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });
});

describe('design token contrast (WCAG AA)', () => {
  it.each(contrastPairs.map((pair) => [`${pair.fg} on ${pair.bg} (${pair.use})`, pair] as const))(
    '%s',
    (_label, pair) => {
      const ratio = contrastRatio(resolveColor(pair.fg), resolveColor(pair.bg));
      expect(ratio, `${pair.fg} on ${pair.bg} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(
        pair.min,
      );
    },
  );

  it('keeps the brand yellow for large marks and ink-on-yellow, never yellow text on white', () => {
    expect(contrastRatio(brand.sunnyYellow, '#FFFFFF')).toBeLessThan(3);
    expect(contrastRatio(brand.navy, brand.sunnyYellow)).toBeGreaterThan(7);
  });
});

describe('token integrity', () => {
  it('maps every semantic colour to an existing palette entry', () => {
    for (const [name, key] of Object.entries(semanticColors)) {
      expect(palette[key], name).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('keeps the brand hexes of the fresh-market theme', () => {
    expect(brand).toEqual({
      leafGreen: '#0C7A32',
      freshGreen: '#18943A',
      deepGreen: '#053B1B',
      lime: '#9BCB3C',
      sunnyYellow: '#FFC83D',
      navy: '#101828',
      blush: '#FFEEF2',
    });
  });
});
