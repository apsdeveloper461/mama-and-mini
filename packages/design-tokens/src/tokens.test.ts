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

  it('documents why brand rose and mint are not used for body text', () => {
    expect(contrastRatio(brand.rosePink, brand.cream)).toBeLessThan(4.5);
    expect(contrastRatio('#FFFFFF', brand.rosePink)).toBeLessThan(4.5);
    expect(contrastRatio(brand.freshMint, brand.cream)).toBeLessThan(3);
  });
});

describe('token integrity', () => {
  it('maps every semantic colour to an existing palette entry', () => {
    for (const [name, key] of Object.entries(semanticColors)) {
      expect(palette[key], name).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('keeps the brand hexes from the Brand Guide', () => {
    expect(brand).toEqual({
      rosePink: '#EF5675',
      freshMint: '#63C5AE',
      sunnyYellow: '#F8B84E',
      plumGrey: '#3B2A35',
      cream: '#FFF9F4',
      blushTint: '#FFE9EE',
      mintTint: '#E6F6F1',
    });
  });
});
