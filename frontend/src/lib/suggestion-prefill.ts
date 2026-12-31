/** A suggestion turned into what the bill form and the rule editor open with. */
import type { BillSuggestion, RuleSuggestion } from '@/types/suggestion';
import type { Transaction } from '@/types/transaction';
import type { RuleConditionNode, TransactionRule } from '@/types/transaction-rule';

const MAX_NAME = 100;

export function billTemplate(s: BillSuggestion): Transaction {
  return {
    accountId: s.accountId,
    payeeId: s.payeeId,
    payeeName: s.payeeName,
    categoryId: s.categoryId,
    amount: s.amount,
    currencyCode: s.currencyCode,
    isTransfer: false,
    isSplit: false,
  } as Transaction;
}

/**
 * The unsaved rule a suggestion describes. `payee-category` is not a rule: it
 * is answered on the Payees page.
 */
export function ruleFromSuggestion(s: RuleSuggestion, name: string): TransactionRule {
  const conditions: RuleConditionNode[] = [];
  if (s.accountId) conditions.push({ field: 'accountId', op: 'eq', value: s.accountId });
  if (s.payeeId) conditions.push({ field: 'payeeId', op: 'eq', value: s.payeeId });
  else if (s.matchText) conditions.push({ field: 'payeeText', op: 'startsWith', value: s.matchText });
  conditions.push({ field: 'type', op: 'eq', value: s.amountSign < 0 ? 'EXPENSE' : 'INCOME' });

  const action: TransactionRule['actions'][number] =
    s.type === 'transfer'
      ? {
          type: 'convert_to_transfer',
          clearCategory: true,
          ...(s.amountSign < 0
            ? { toAccountId: s.linkedAccountId as string }
            : { fromAccountId: s.linkedAccountId as string }),
        }
      : { type: 'set_category', categoryId: s.categoryId as string, onlyIfEmpty: true };

  return {
    name: name.slice(0, MAX_NAME),
    enabled: true,
    triggers: ['create', 'import'],
    stopProcessing: false,
    activeFrom: null,
    activeTo: null,
    condition: { all: conditions },
    actions: [action],
  } as unknown as TransactionRule;
}
