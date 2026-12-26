'use client';

import { FormEvent, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AccountSelect } from '@/components/accounts/shared/AccountSelect';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { FormActions } from '@/components/ui/FormActions';
import { Select } from '@/components/ui/Select';
import { useAccountOptionLabel } from '@/hooks/useMainAccountName';
import { buildAccountDropdownOptions } from '@/lib/account-utils';
import { getDecimalPlacesForCurrency } from '@/lib/format';
import type { Account } from '@/types/account';
import type { Security } from '@/types/investment';
import {
  STATEMENT_AMOUNT_FIELDS,
  fieldName,
  returnLabel,
  type CreateInvestmentTaxStatementData,
  type InvestmentTaxStatement,
  type StatementAmountField,
} from '@/types/investment-tax-statement';

/** The form's sections, in the order a statement lists them. */
const SECTIONS: ReadonlyArray<{ key: string; fields: readonly StatementAmountField[] }> = [
  {
    key: 'australianIncome',
    fields: ['nonPrimaryProductionIncome', 'frankedDistributions', 'frankingCredits', 'tfnAmountsWithheld'],
  },
  { key: 'capitalGains', fields: ['netCapitalGain', 'totalCapitalGains'] },
  {
    key: 'foreignIncome',
    fields: ['assessableForeignIncome', 'otherNetForeignIncome', 'foreignIncomeTaxOffset'],
  },
  { key: 'amitCostBase', fields: ['amitCostBaseIncrease', 'amitCostBaseDecrease'] },
];

type Draft = Record<StatementAmountField, number | undefined>;

/** Whether a statement can name the account: it holds securities, and is never a pair's cash half. */
export function holdsSecurities(account: Account): boolean {
  return account.accountType === 'INVESTMENT' && account.accountSubType !== 'INVESTMENT_CASH';
}

interface InvestmentTaxStatementFormProps {
  /** The statement being edited; `null` for a new one. */
  statement: InvestmentTaxStatement | null;
  financialYear: number;
  accounts: Account[];
  securities: Security[];
  onSubmit: (data: CreateInvestmentTaxStatementData) => Promise<void>;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

/**
 * One holding's end-of-financial-year tax statement
 * (docs/specs/investment-tax-statements.md): the account (HIN) and security
 * are chosen once; the figures are typed from the statement. An empty figure
 * is sent as zero, which is what a statement that leaves a line blank says.
 */
export function InvestmentTaxStatementForm({
  statement,
  financialYear,
  accounts,
  securities,
  onSubmit,
  onCancel,
  onDirtyChange,
}: InvestmentTaxStatementFormProps) {
  const t = useTranslations('taxes.statements');
  const accountOptionLabel = useAccountOptionLabel();
  const [accountId, setAccountId] = useState(statement?.accountId ?? '');
  const [securityId, setSecurityId] = useState(statement?.securityId ?? '');
  const initial = useMemo(
    () =>
      Object.fromEntries(
        STATEMENT_AMOUNT_FIELDS.map((field) => [field, statement ? statement[field] : undefined]),
      ) as Draft,
    [statement],
  );
  const [draft, setDraft] = useState<Draft>(initial);
  // Unless chosen, a stock's statement is a company's dividend statement.
  const [chosenType, setChosenType] = useState<boolean | null>(statement?.companyDividend ?? null);
  const companyDividend =
    chosenType ?? securities.find((s) => s.id === securityId)?.securityType === 'STOCK';
  const [submitting, setSubmitting] = useState(false);

  const currencyCode =
    statement?.currencyCode ?? accounts.find((a) => a.id === accountId)?.currencyCode ?? null;
  const decimalPlaces = currencyCode ? getDecimalPlacesForCurrency(currencyCode) : undefined;

  const holdingOptions = useMemo(
    () => [
      { value: '', label: t('form.chooseAccount') },
      ...buildAccountDropdownOptions(
        accounts,
        (a) => holdsSecurities(a) && (!a.isClosed || a.id === accountId),
        accountOptionLabel,
      ),
    ],
    [accounts, accountId, accountOptionLabel, t],
  );
  const securityOptions = useMemo(
    () => [
      { value: '', label: t('form.chooseSecurity') },
      ...[...securities]
        .sort((a, b) => a.symbol.localeCompare(b.symbol))
        .map((s) => ({ value: s.id, label: t('form.securityOption', { symbol: s.symbol, name: s.name }) })),
    ],
    [securities, t],
  );

  const markDirty = () => onDirtyChange?.(true);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accountId || !securityId) return;
    setSubmitting(true);
    try {
      const amounts = Object.fromEntries(
        STATEMENT_AMOUNT_FIELDS.map((field) => [field, draft[field] ?? 0]),
      ) as Record<StatementAmountField, number>;
      await onSubmit({ accountId, securityId, financialYear, companyDividend, ...amounts });
    } catch {
      // The page reports the failure; the form stays open with what was typed.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('form.help', { year: financialYear })}</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <AccountSelect
          label={t('form.account')}
          options={holdingOptions}
          value={accountId}
          disabled={statement !== null}
          onChange={(e) => {
            setAccountId(e.target.value);
            markDirty();
          }}
          required
        />
        <Select
          label={t('form.security')}
          options={securityOptions}
          value={securityId}
          disabled={statement !== null}
          onChange={(e) => {
            setSecurityId(e.target.value);
            markDirty();
          }}
          required
        />
        <Select
          label={t('form.statementType')}
          options={[
            { value: 'trust', label: t('form.trustStatement') },
            { value: 'company', label: t('form.companyStatement') },
          ]}
          value={companyDividend ? 'company' : 'trust'}
          onChange={(e) => {
            setChosenType(e.target.value === 'company');
            markDirty();
          }}
        />
      </div>
      {SECTIONS.map((section) => (
        <fieldset key={section.key}>
          <legend className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {t(`sections.${section.key}`)}
          </legend>
          <div className="mt-2 grid grid-cols-1 gap-4 md:grid-cols-2">
            {section.fields.map((field) => {
              const code = returnLabel(field, companyDividend);
              const name = t(`fields.${fieldName(field, companyDividend)}`);
              return (
                <CurrencyInput
                  key={field}
                  label={code ? t('form.labelWithCode', { code, label: name }) : name}
                  value={draft[field]}
                  decimalPlaces={decimalPlaces}
                  allowNegative={false}
                  onChange={(value) => {
                    setDraft((d) => ({ ...d, [field]: value }));
                    markDirty();
                  }}
                />
              );
            })}
          </div>
        </fieldset>
      ))}
      <p className="text-xs text-gray-500 dark:text-gray-400">{t('form.costBaseNote')}</p>
      <FormActions
        onCancel={onCancel}
        isSubmitting={submitting}
        submitDisabled={!accountId || !securityId}
      />
    </form>
  );
}
