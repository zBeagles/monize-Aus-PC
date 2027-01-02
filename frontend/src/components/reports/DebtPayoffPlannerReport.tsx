'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Card, CARD_CLASS } from '@/components/ui/Card';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/LoadingSkeleton';
import { NumericInput } from '@/components/ui/NumericInput';
import { SEGMENTED_GROUP_CLASS, segmentClass } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/Select';
import { TABLE_BODY_CLASS, Th, Td } from '@/components/ui/Table';
import { ReportError } from '@/components/reports/ReportError';
import { useDebtPlanAccounts, type DebtPlanAccount } from '@/hooks/useDebtPlanAccounts';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import {
  planDebtPayoff,
  type PayoffPlan,
  type PayoffStrategy,
  type PlanDebt,
} from '@/lib/debt-payoff-plan';
import { advanceDate } from '@/lib/loan-schedule';
import { entryDecimalPlaces, moneyDecimalsForCurrency, roundMoney } from '@/lib/format';
import { parseLocalDate } from '@/lib/utils';

const STRATEGIES: PayoffStrategy[] = ['MINIMUM', 'AVALANCHE', 'SNOWBALL'];

/** What the reader typed over one debt. */
interface DebtEntry {
  left?: boolean;
  payment?: number;
  rate?: number;
}

interface Row {
  debt: DebtPlanAccount;
  entry: DebtEntry;
  balance: number;
  rate: number | null;
  payment: number | null;
  /** The debt as the planner takes it; null when something is missing. */
  plan: PlanDebt | null;
}

function toRow(debt: DebtPlanAccount, entry: DebtEntry, todayYmd: string): Row {
  const { account } = debt;
  if (!debt.revolving) {
    return {
      debt,
      entry,
      balance: debt.input?.startingBalance ?? -account.currentBalance,
      rate: debt.input?.annualRate ?? null,
      payment: debt.input?.paymentAmount ?? null,
      plan: debt.input ? { id: account.id, input: debt.input } : null,
    };
  }
  const balance = -account.currentBalance;
  const rate = account.interestRate != null ? Number(account.interestRate) : (entry.rate ?? null);
  // A line of credit can store a fortnightly or weekly repayment, which is not
  // a monthly figure.
  const stored =
    !account.paymentFrequency || account.paymentFrequency === 'MONTHLY'
      ? Number(account.paymentAmount)
      : 0;
  const payment = entry.payment ?? (stored > 0 ? stored : null);
  const usable = rate !== null && payment !== null && payment > 0;
  return {
    debt,
    entry,
    balance,
    rate,
    payment,
    plan: usable
      ? {
          id: account.id,
          input: {
            startingBalance: balance,
            annualRate: rate,
            paymentAmount: payment,
            frequency: 'MONTHLY',
            firstPaymentDate: advanceDate(parseLocalDate(todayYmd), 'MONTHLY'),
          },
        }
      : null,
  };
}

export function DebtPayoffPlannerReport() {
  const t = useTranslations('reports');
  const { debts, todayYmd, isLoading, error, reload } = useDebtPlanAccounts();
  const { formatCurrency, formatPercent, defaultCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const [strategy, setStrategy] = useState<PayoffStrategy>('AVALANCHE');
  const [extra, setExtra] = useState<number | undefined>(undefined);
  const [chosenCurrency, setChosenCurrency] = useState('');
  const [entries, setEntries] = useState<Record<string, DebtEntry>>({});

  // Debts in different currencies are planned apart: one extra amount cannot
  // be paid in two currencies, and nothing here converts.
  const currencies = [...new Set(debts.map((d) => d.account.currencyCode))].sort();
  const currency = currencies.includes(chosenCurrency)
    ? chosenCurrency
    : currencies.includes(defaultCurrency)
      ? defaultCurrency
      : (currencies[0] ?? defaultCurrency);
  const decimals = moneyDecimalsForCurrency(currency);
  const money = (value: number) => formatCurrency(value, currency);

  const rows = debts
    .filter((d) => d.account.currencyCode === currency)
    .map((d) => toRow(d, entries[d.account.id] ?? {}, todayYmd));
  const included = rows.filter((r) => !r.entry.left);
  const planDebts = included.flatMap((r) => (r.plan ? [r.plan] : []));
  const planKey = JSON.stringify(planDebts);
  const plans = useMemo(
    () =>
      Object.fromEntries(
        STRATEGIES.map((s) => [
          s,
          planDebtPayoff(planDebts, {
            strategy: s,
            extraMonthly: extra ?? 0,
            todayYmd,
            decimals,
          }),
        ]),
      ) as Record<PayoffStrategy, PayoffPlan>,
    // `planDebts` is rebuilt every render; its serialised form is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [planKey, extra, todayYmd, decimals],
  );

  if (error) return <ReportError onRetry={reload} />;
  if (isLoading) {
    return (
      <div className={`${CARD_CLASS} p-6`}>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (debts.length === 0) {
    return (
      <div className={`${CARD_CLASS} p-6`}>
        <EmptyState title={t('debtPayoffPlanner.empty')} />
      </div>
    );
  }

  const update = (id: string, patch: DebtEntry) =>
    setEntries((current) => ({ ...current, [id]: { ...current[id], ...patch } }));

  // A debt with something missing is part of the plan's answer: without it
  // there is no debt-free date to give.
  const missing = included.filter((r) => !r.plan);
  const complete = (plan: PayoffPlan) => missing.length === 0 && plan.debtFreeDate !== null;
  const minimum = plans.MINIMUM;
  const selected = plans[strategy];
  const nameOf = new Map(rows.map((r) => [r.debt.account.id, r]));
  const unknown = t('debtPayoffPlanner.unknown');
  const orderStrategy = strategy === 'MINIMUM' ? 'AVALANCHE' : strategy;

  return (
    <div className="space-y-6">
      <div className={`${CARD_CLASS} p-4`}>
        <div className="flex flex-wrap items-end gap-4">
          {currencies.length > 1 && (
            <Select
              label={t('debtPayoffPlanner.currency')}
              value={currency}
              onChange={(e) => setChosenCurrency(e.target.value)}
              options={currencies.map((code) => ({ value: code, label: code }))}
            />
          )}
          <CurrencyInput
            label={t('debtPayoffPlanner.extra')}
            value={extra}
            onChange={setExtra}
            allowNegative={false}
            decimalPlaces={entryDecimalPlaces(currency)}
          />
          <div className={SEGMENTED_GROUP_CLASS}>
            {(['AVALANCHE', 'SNOWBALL'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={orderStrategy === s}
                onClick={() => setStrategy(s)}
                className={segmentClass(orderStrategy === s)}
              >
                {t(`debtPayoffPlanner.strategy.${s}`)}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
          {t(`debtPayoffPlanner.explain.${orderStrategy}`)}
        </p>
      </div>

      {missing.length > 0 && (
        <Card className="p-4" role="alert">
          <p className="text-sm text-amber-700 dark:text-amber-300">
            {t('debtPayoffPlanner.incomplete', {
              names: missing.map((r) => r.debt.account.name).join(', '),
            })}
          </p>
        </Card>
      )}

      <Card className="p-4 overflow-x-auto">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-3">
          {t('debtPayoffPlanner.compare')}
        </h2>
        <table className="min-w-full">
          <thead>
            <tr>
              <Th>{t('debtPayoffPlanner.plan')}</Th>
              <Th>{t('debtPayoffPlanner.debtFree')}</Th>
              <Th align="right">{t('debtPayoffPlanner.interest')}</Th>
              <Th align="right">{t('debtPayoffPlanner.saved')}</Th>
            </tr>
          </thead>
          <tbody>
            {STRATEGIES.map((s) => {
              const plan = plans[s];
              const known = complete(plan);
              const saved =
                s !== 'MINIMUM' && known && complete(minimum)
                  ? roundMoney(minimum.totalInterest! - plan.totalInterest!, decimals)
                  : null;
              return (
                <tr key={s} data-testid={`plan-${s}`}>
                  <Td>{t(`debtPayoffPlanner.strategy.${s}`)}</Td>
                  <Td>{known ? formatDate(plan.debtFreeDate!) : unknown}</Td>
                  <Td align="right">{known ? money(plan.totalInterest!) : unknown}</Td>
                  <Td align="right">
                    {s === 'MINIMUM' ? '-' : saved === null ? unknown : money(saved)}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      {selected.debts.length > 0 && (
        <Card className="p-4 overflow-x-auto">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-3">
            {t('debtPayoffPlanner.order')}
          </h2>
          <table className="min-w-full">
            <thead>
              <tr>
                <Th>#</Th>
                <Th>{t('debtPayoffPlanner.debt')}</Th>
                <Th align="right">{t('debtPayoffPlanner.owing')}</Th>
                <Th align="right">{t('debtPayoffPlanner.rate')}</Th>
                <Th>{t('debtPayoffPlanner.paidOff')}</Th>
                <Th align="right">{t('debtPayoffPlanner.interest')}</Th>
              </tr>
            </thead>
            <tbody>
              {selected.debts.map((planned, index) => {
                const row = nameOf.get(planned.id)!;
                return (
                  <tr key={planned.id} data-testid="order-row">
                    <Td>{index + 1}</Td>
                    <Td>
                      {row.debt.account.name}
                      {row.debt.balloon && (
                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                          {t('debtPayoffPlanner.balloon')}
                        </span>
                      )}
                    </Td>
                    <Td align="right">{money(row.balance)}</Td>
                    <Td align="right">{formatPercent(row.rate!)}</Td>
                    <Td>
                      {planned.payoffDate ? (
                        formatDate(planned.payoffDate)
                      ) : (
                        <Badge variant="amber">
                          {!planned.neverAmortizes && planned.repaymentsStop
                            ? t('debtPayoffPlanner.repaymentsStop', {
                                date: formatDate(planned.repaymentsStop.date),
                                amount: money(planned.repaymentsStop.balance),
                              })
                            : t(
                                planned.neverAmortizes
                                  ? 'debtPayoffPlanner.belowInterest'
                                  : 'debtPayoffPlanner.tooLong',
                              )}
                        </Badge>
                      )}
                    </Td>
                    <Td align="right">
                      {planned.interest === null ? unknown : money(planned.interest)}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Card className="p-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1">
          {t('debtPayoffPlanner.yourDebts')}
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">
          {t('debtPayoffPlanner.yourDebtsHelp')}
        </p>
        <ul className={TABLE_BODY_CLASS}>
          {rows.map(({ debt, entry, balance, payment, rate }) => {
            const { account, revolving, reason } = debt;
            return (
              <li key={account.id} className="py-3 flex flex-wrap items-end gap-4">
                <label className="flex items-center gap-2 min-w-[14rem] text-gray-900 dark:text-gray-100">
                  <input
                    type="checkbox"
                    checked={!entry.left}
                    onChange={(e) => update(account.id, { left: !e.target.checked })}
                  />
                  <span>
                    {account.name}
                    <span className="block text-sm text-gray-500 dark:text-gray-400">
                      {money(balance)}
                    </span>
                  </span>
                </label>
                {revolving && (
                  <CurrencyInput
                    label={t('debtPayoffPlanner.monthlyRepayment', { name: account.name })}
                    value={payment ?? undefined}
                    onChange={(value) => update(account.id, { payment: value ?? 0 })}
                    allowNegative={false}
                    decimalPlaces={entryDecimalPlaces(currency)}
                  />
                )}
                {revolving && account.interestRate == null && (
                  <NumericInput
                    label={t('debtPayoffPlanner.annualRate', { name: account.name })}
                    value={rate ?? undefined}
                    onChange={(value) => update(account.id, { rate: value })}
                    decimalPlaces={4}
                    min={0}
                    max={100}
                    suffix="%"
                  />
                )}
                {revolving && (payment === null || payment <= 0 || rate === null) && (
                  <p className="text-sm text-amber-700 dark:text-amber-300">
                    {t(
                      rate === null
                        ? 'debtPayoffPlanner.enterRate'
                        : 'debtPayoffPlanner.enterRepayment',
                    )}
                  </p>
                )}
                {reason && (
                  <p className="text-sm text-amber-700 dark:text-amber-300">
                    {t(`debtPayoffPlanner.reason.${reason}`)}{' '}
                    <Link href={`/accounts/${account.id}`} className="underline">
                      {t('debtPayoffPlanner.openAccount')}
                    </Link>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
