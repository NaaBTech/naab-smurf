import { describe, expect, it } from 'vitest';
import { formatCompact } from './format';

describe('formatCompact', () => {
  it('rolls over instead of printing 1000k', () => {
    expect(formatCompact(999_500)).toBe('1.0m');
    expect(formatCompact(9_950)).toBe('10k');
  });

  it('handles negatives and non-finite values', () => {
    expect(formatCompact(-12_000)).toBe('-12k');
    expect(formatCompact(Number.POSITIVE_INFINITY)).toBe('—');
    expect(formatCompact(Number.NaN)).toBe('—');
  });

  it('keeps ordinary values unchanged', () => {
    expect(formatCompact(999)).toBe('999');
    expect(formatCompact(1_500)).toBe('1.5k');
    expect(formatCompact(2_500_000)).toBe('2.5m');
  });
});
