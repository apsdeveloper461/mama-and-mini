import { describe, expect, it } from 'vitest';
import { landmarkLine } from './address';

describe('landmarkLine', () => {
  it('adds "Near" only when it is missing', () => {
    expect(landmarkLine('Liberty Market')).toBe('Near Liberty Market');
    expect(landmarkLine('Near Liberty Market')).toBe('Near Liberty Market');
    expect(landmarkLine('  near the mosque ')).toBe('near the mosque');
    expect(landmarkLine('Nearby park')).toBe('Near Nearby park');
  });
});
