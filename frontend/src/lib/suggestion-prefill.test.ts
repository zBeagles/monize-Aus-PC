import { describe, it, expect } from 'vitest';
import { draftFromRule } from '@/lib/rule-draft';
import { ruleFromSuggestion } from './suggestion-prefill';
import type { RuleSuggestion } from '@/types/suggestion';

const base: RuleSuggestion = {
  key: 'k',
  type: 'transfer',
  payeeId: null,
  payeeName: 'SAVINGS PLAN',
  matchText: 'SAVINGS PLAN',
  categoryId: null,
  categoryName: null,
  accountId: 'a',
  accountName: 'Everyday',
  linkedAccountId: 'b',
  linkedAccountName: 'Savings',
  amountSign: -1,
  occurrences: 3,
  samples: [],
};

describe('ruleFromSuggestion', () => {
  it('builds rules the editor reads without repairs', () => {
    const category: RuleSuggestion = {
      ...base,
      type: 'category',
      accountId: null,
      linkedAccountId: null,
      categoryId: 'c',
    };
    for (const s of [base, { ...base, amountSign: 1 as const }, category]) {
      expect(draftFromRule(ruleFromSuggestion(s, 'Suggested')).repaired).toBe(0);
    }
  });

  it('turns an outgoing series into a transfer to the other account', () => {
    expect(ruleFromSuggestion(base, 'n').actions[0]).toMatchObject({
      type: 'convert_to_transfer',
      toAccountId: 'b',
    });
  });
});
