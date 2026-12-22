import { describe, expect, it, vi } from 'vitest';
import type { InvestmentTransaction } from '@/types/investment';
import { buildInvestmentTxActions, isStatementOwned } from './InvestmentTransactionListParts';

const labels = { edit: 'Edit', duplicate: 'Duplicate', delete: 'Delete' };
const handlers = { onEdit: vi.fn(), onDuplicate: vi.fn(), onDeleteClick: vi.fn() };
const row = (action: InvestmentTransaction['action']) =>
  ({ id: 'tx-1', action }) as unknown as InvestmentTransaction;

describe('buildInvestmentTxActions', () => {
  it('offers edit, copy and delete on an ordinary row', () => {
    const actions = buildInvestmentTxActions(row('BUY'), labels, handlers);
    expect(actions.filter((a) => !a.hidden).map((a) => a.key)).toEqual(['edit', 'duplicate', 'delete']);
  });

  it("offers nothing on a tax statement's cost base adjustment (docs/specs/amit-cost-base-adjustment.md)", () => {
    const actions = buildInvestmentTxActions(row('COST_BASE_ADJUSTMENT'), labels, handlers);
    expect(actions.filter((a) => !a.hidden)).toEqual([]);
  });
});

describe('isStatementOwned', () => {
  it('is true only for COST_BASE_ADJUSTMENT', () => {
    expect(isStatementOwned(row('COST_BASE_ADJUSTMENT'))).toBe(true);
    expect(isStatementOwned(row('RETURN_OF_CAPITAL'))).toBe(false);
  });
});
