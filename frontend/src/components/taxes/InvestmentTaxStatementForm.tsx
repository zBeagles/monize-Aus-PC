'use client';

import { FormEvent, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AccountSelect } from '@/components/accounts/shared/AccountSelect';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { FormActions } from '@/components/ui/FormActions';
import { StatementPdfImport } from '@/components/taxes/StatementPdfImport';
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
  type HoldingPair,
  type InvestmentTaxStatement,
  type StatementAmountField,
  type StatementPdfReading,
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
  /** The year on the open page, or the edited statement's. */
  financialYear: number;
  /** The years a new statement can be for. */
  years: readonly number[];
  /** The years each account held each security; `null` when unknown, which filters nothing. */
  holdingPairs: readonly HoldingPair[] | null;
  accounts: Account[];
  securities: Security[];
  onSubmit: (data: CreateInvestmentTaxStatementData) => Promise<void>;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

/** Whether any pair fits what is chosen; a blank choice fits anything. */
function accountHolds(pairs: readonly HoldingPair[], accountId: string, securityId: string): boolean {
  return pairs.some(
    (p) => (!accountId || p.accountId === accountId) && (!securityId || p.securityId === securityId),
  );
}

/**
 * The one security a statement names: a row that is the fund's name (never a
 * part of a longer one), or failing that the one code printed.
 */
function matchSecurity(securities: Security[], reading: StatementPdfReading): Security | null {
  const plain = (value: string) =>
    value
      .replace(/\([^)]*\)/g, ' ')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/ etf\b/g, '')
      .trim();
  const rows = new Set(reading.text.split('\n').map(plain));
  const named = securities.filter((s) => rows.has(plain(s.name)));
  const held = named.length
    ? named
    : securities.filter((s) => reading.codes.includes(s.symbol.split('.')[0].toUpperCase()));
  return held.length === 1 ? held[0] : null;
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
  years,
  holdingPairs,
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
  // The reader's own choice wins over the PDF's year, which wins over the page's.
  const [chosenYear, setChosenYear] = useState<number | null>(null);
  const [pdfYear, setPdfYear] = useState<number | null>(null);
  const year = chosenYear ?? pdfYear ?? financialYear;

  // A deactivated security only if an account held it (it may be sold since).
  const knownSecurities = useMemo(
    () => securities.filter((s) => s.isActive !== false || holdingPairs?.some((p) => p.securityId === s.id)),
    [securities, holdingPairs],
  );
  const pairsFor = (fy: number) => holdingPairs?.filter((p) => p.financialYears.includes(fy)) ?? null;
  const yearPairs = pairsFor(year);
  // Each picker offers only what goes with the other's choice.
  const securitiesIn = (pairs: readonly HoldingPair[] | null) =>
    pairs === null || !accountId
      ? knownSecurities
      : knownSecurities.filter((s) => pairs.some((p) => p.accountId === accountId && p.securityId === s.id));
  const accountSecurities = securitiesIn(yearPairs);

  const currencyCode =
    statement?.currencyCode ?? accounts.find((a) => a.id === accountId)?.currencyCode ?? null;
  const decimalPlaces = currencyCode ? getDecimalPlacesForCurrency(currencyCode) : undefined;

  const holdingOptions = useMemo(
    () => [
      { value: '', label: t('form.chooseAccount') },
      ...buildAccountDropdownOptions(
        accounts,
        (a) =>
          a.id === accountId ||
          (holdsSecurities(a) &&
            (yearPairs === null
              ? !a.isClosed
              : yearPairs.some((p) => p.accountId === a.id && (!securityId || p.securityId === securityId)))),
        accountOptionLabel,
      ),
    ],
    [accounts, accountId, securityId, yearPairs, accountOptionLabel, t],
  );
  const securityOptions = useMemo(
    () => [
      { value: '', label: t('form.chooseSecurity') },
      // The chosen one always shows, so nothing hidden can be saved.
      ...securities
        .filter((s) => s.id === securityId || (!statement && accountSecurities.includes(s)))
        .sort((a, b) => a.symbol.localeCompare(b.symbol))
        .map((s) => ({ value: s.id, label: t('form.securityOption', { symbol: s.symbol, name: s.name }) })),
    ],
    [statement, securities, securityId, accountSecurities, t],
  );

  const markDirty = () => onDirtyChange?.(true);

  const [pdfReading, setPdfReading] = useState<StatementPdfReading | null>(null);
  // The security a PDF chose, which the next PDF may change again.
  const [pickedByPdf, setPickedByPdf] = useState('');
  const [hasFilled, setHasFilled] = useState(false);
  const applyReading = (reading: StatementPdfReading) => {
    setPdfReading(reading);
    const readYear = reading.financialYear !== null && years.includes(reading.financialYear) ? reading.financialYear : null;
    if (!statement) setPdfYear(readYear);
    const found = Object.keys(reading.amounts).length > 0;
    // Nothing to fill and nothing an earlier PDF filled: keep what was typed.
    if (!found && !hasFilled && reading.unclear.length === 0) return;
    const blanks = Object.fromEntries(reading.unclear.map((field) => [field, undefined]));
    // From the start each time, so a second PDF leaves nothing of the first.
    setDraft({ ...initial, ...reading.amounts, ...blanks });
    setHasFilled(found);
    // An AMIT statement is a trust's.
    if (found) setChosenType(false);
    if (!statement && (!securityId || securityId === pickedByPdf)) {
      const match = matchSecurity(securitiesIn(pairsFor(chosenYear ?? readYear ?? financialYear)), reading)?.id ?? '';
      setSecurityId(match);
      setPickedByPdf(match);
    }
    markDirty();
  };
  const pdfSecurity = pdfReading ? matchSecurity(knownSecurities, pdfReading) : null;
  const fieldLabel = (field: StatementAmountField) => t(`fields.${fieldName(field, companyDividend)}`);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!accountId || !securityId) return;
    setSubmitting(true);
    try {
      const amounts = Object.fromEntries(
        STATEMENT_AMOUNT_FIELDS.map((field) => [field, draft[field] ?? 0]),
      ) as Record<StatementAmountField, number>;
      await onSubmit({ accountId, securityId, financialYear: year, companyDividend, ...amounts });
    } catch {
      // The page reports the failure; the form stays open with what was typed.
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('form.help', { year })}</p>
      <StatementPdfImport onRead={applyReading} />
      {pdfReading && (
        <div role="status" className="space-y-1 text-sm text-gray-700 dark:text-gray-300">
          <p>
            {Object.keys(pdfReading.amounts).length === 0
              ? t('pdf.nothingFound')
              : t('pdf.filled', { count: Object.keys(pdfReading.amounts).length })}
          </p>
          {pdfReading.unclear.length > 0 && (
            <p className="text-amber-700 dark:text-amber-400">
              {t('pdf.unclear', { fields: pdfReading.unclear.map(fieldLabel).join(', ') })}
            </p>
          )}
          {statement && Object.keys(pdfReading.amounts).length > 0 && <p>{t('pdf.kept')}</p>}
          {!statement && pdfSecurity && !accountSecurities.includes(pdfSecurity) && (
            <p className="text-amber-700 dark:text-amber-400">
              {t('pdf.notInAccount', { symbol: pdfSecurity.symbol, year })}
            </p>
          )}
          {pdfSecurity && securityId && pdfSecurity.id !== securityId && (
            <p className="text-amber-700 dark:text-amber-400">
              {t('pdf.otherSecurity', { symbol: pdfSecurity.symbol })}
            </p>
          )}
          {pdfReading.financialYear !== null && pdfReading.financialYear !== year && (
            <p className="text-amber-700 dark:text-amber-400">
              {t('pdf.otherYear', { found: pdfReading.financialYear, year })}
            </p>
          )}
        </div>
      )}
      {!statement && yearPairs !== null && !accountHolds(yearPairs, accountId, securityId) && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {t(accountId || securityId ? 'form.notHeld' : 'form.noneHeld', { year })}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Select
          label={t('financialYear')}
          options={(statement ? [financialYear] : years).map((y) => ({ value: String(y), label: t('yearOption', { year: y }) }))}
          value={String(year)}
          disabled={statement !== null}
          onChange={(e) => {
            setChosenYear(Number(e.target.value));
            markDirty();
          }}
        />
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
