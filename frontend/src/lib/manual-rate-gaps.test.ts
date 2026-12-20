import { describe, it, expect } from 'vitest';
import { datesToCoverRun, shiftYmd } from './manual-rate-gaps';

describe('shiftYmd', () => {
  it('moves across month and year ends', () => {
    expect(shiftYmd('2025-12-20', 45)).toBe('2026-02-03');
    expect(shiftYmd('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('refuses an unreadable date', () => {
    expect(shiftYmd('20/12/2025', 1)).toBeNull();
  });
});

describe('datesToCoverRun', () => {
  it('asks for one date when the run fits inside one rate age', () => {
    expect(datesToCoverRun('2025-03-01', '2025-03-01')).toEqual(['2025-03-01']);
    expect(datesToCoverRun('2025-03-01', '2025-04-15')).toEqual(['2025-03-01']);
  });

  it('asks for another date each 45 days until the run is covered', () => {
    expect(datesToCoverRun('2025-03-01', '2025-04-16')).toEqual(['2025-03-01', '2025-04-15']);
    expect(datesToCoverRun('2025-01-01', '2025-06-30')).toEqual([
      '2025-01-01',
      '2025-02-15',
      '2025-04-01',
      '2025-05-16',
    ]);
  });
});
