import { describe, expect, it } from 'vitest';
import { splitRatioFor } from './split-ratio';

describe('splitRatioFor', () => {
  it('keeps tidy ratios exact', () => {
    expect(splitRatioFor(2, 1)).toBe(2);
    expect(splitRatioFor(1, 2)).toBe(0.5);
  });

  it('rounds a repeating quotient to 8 places', () => {
    // 1234.567 / 1789.123 = 0.6900403158418957...
    expect(splitRatioFor(1234.567, 1789.123)).toBe(0.69004032);
  });

  it('returns 0 when a count is missing or the old count is not positive', () => {
    expect(splitRatioFor(NaN, 1)).toBe(0);
    expect(splitRatioFor(1, 0)).toBe(0);
    expect(splitRatioFor(1, -2)).toBe(0);
  });
});
