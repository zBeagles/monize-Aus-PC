import { describe, it, expect } from 'vitest';
import { receiptSearchParams } from './receipt-search';

describe('receiptSearchParams origin', () => {
  it('sends the origin, so the export review is not answered with emails', () => {
    expect(receiptSearchParams({ origin: 'export' })).toEqual({ origin: 'export' });
    expect(receiptSearchParams({})).toEqual({});
  });
});
