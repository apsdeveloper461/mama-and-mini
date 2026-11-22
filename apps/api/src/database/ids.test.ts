import { describe, expect, it } from 'vitest';
import { backoffSeconds } from '../modules/jobs/job-runner';
import { uuidv7 } from './ids';

describe('uuidv7', () => {
  it('produces RFC 9562 version 7 UUIDs', () => {
    const id = uuidv7();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('sorts by creation time', () => {
    const earlier = uuidv7(Date.UTC(2026, 0, 1));
    const later = uuidv7(Date.UTC(2026, 0, 2));
    expect(earlier < later).toBe(true);
  });
});

describe('job backoff', () => {
  it('follows the 1m / 5m / 30m / 2h / 6h schedule', () => {
    expect([1, 2, 3, 4, 5, 6].map(backoffSeconds)).toEqual([60, 300, 1_800, 7_200, 21_600, 21_600]);
  });
});
