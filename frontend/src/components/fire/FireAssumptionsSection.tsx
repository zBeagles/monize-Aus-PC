'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { MultiSelect } from '@/components/ui/MultiSelect';
import { CARD_CLASS } from '@/components/ui/Card';
import { MoneyField, PercentField, WholeField } from './FireFields';
import { FireSpendingFill } from './FireSpendingFill';
import { accountOptions } from './FirePeopleSection';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { accountsInUse } from '@/lib/fire';
import type { Account, AccountType } from '@/types/account';
import {
  MAX_FIRE_LINKED_ACCOUNTS,
  type FireHomeLoan,
  type FireInputs,
  type FireMortgageInputs,
} from '@/types/fire';

interface FireAssumptionsSectionProps {
  inputs: FireInputs;
  onChange: (inputs: FireInputs) => void;
  /** The owner's Monize accounts; null when they could not be loaded. */
  accounts: Account[] | null;
  /** The picked home loans as last projected; null while unknown. */
  linkedHomeLoans: FireHomeLoan[] | null;
}

const isHomeLoan = (type: AccountType): boolean => type === 'LOAN' || type === 'MORTGAGE';

/** An interest-only or linear mortgage has no level repayment to run. */
const isLevelRepayment = (account: Account): boolean =>
  account.mortgageType !== 'INTEREST_ONLY' && account.mortgageType !== 'LINEAR';

const EMPTY_MORTGAGE: FireMortgageInputs = {
  balance: 0,
  interestRate: 0.06,
  yearsRemaining: 25,
  extraAnnualRepayment: 0,
};

/** Household spending, the mortgage, inflation and the three growth rates. */
export function FireAssumptionsSection({
  inputs,
  onChange,
  accounts,
  linkedHomeLoans,
}: FireAssumptionsSectionProps) {
  const t = useTranslations('fire.assumptions');
  const { formatCurrency, formatPercent } = useNumberFormat();
  const picked = inputs.homeLoanAccountIds ?? [];
  const taken = accountsInUse(inputs);
  const loanOptions = accountOptions(
    accounts ?? [],
    picked,
    t('accountMissing'),
    isHomeLoan,
    isLevelRepayment,
  ).filter(
    (o) => picked.includes(o.value) || !taken.has(o.value),
  );
  const set = (changes: Partial<FireInputs>) => onChange({ ...inputs, ...changes });
  const setMortgage = (changes: Partial<FireMortgageInputs>) =>
    set({ mortgage: { ...(inputs.mortgage ?? EMPTY_MORTGAGE), ...changes } });

  return (
    <section className={`${CARD_CLASS} p-4`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('help')}</p>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <MoneyField
          label={t('annualExpenses')}
          value={inputs.annualExpenses}
          onChange={(v) => set({ annualExpenses: v })}
        />
        <PercentField
          label={t('inflationRate')}
          value={inputs.inflationRate}
          allowNegative
          onChange={(v) => set({ inflationRate: v })}
        />
        <WholeField
          label={t('superMustLastToAge')}
          value={inputs.superMustLastToAge}
          min={50}
          max={110}
          onChange={(v) => set({ superMustLastToAge: v === null ? inputs.superMustLastToAge : v })}
        />
        <PercentField
          label={t('growthRateAccumulation')}
          value={inputs.growthRateAccumulation}
          allowNegative
          onChange={(v) => set({ growthRateAccumulation: v })}
        />
        <PercentField
          label={t('growthRateBridge')}
          value={inputs.growthRateBridge}
          allowNegative
          onChange={(v) => set({ growthRateBridge: v })}
        />
        <PercentField
          label={t('growthRateRetirement')}
          value={inputs.growthRateRetirement}
          allowNegative
          onChange={(v) => set({ growthRateRetirement: v })}
        />
      </div>
      <FireSpendingFill
        hasMortgage={inputs.mortgage !== null || picked.length > 0}
        onUse={(annualExpenses) => set({ annualExpenses })}
      />

      <h3 className="mt-6 text-sm font-medium text-gray-700 dark:text-gray-300">{t('mortgageTitle')}</h3>
      <div className="mt-2 max-w-md">
        <MultiSelect
          label={t('homeLoans')}
          placeholder={accounts ? t('homeLoansNone') : t('accountsUnavailable')}
          options={loanOptions}
          value={picked}
          disabled={!accounts}
          showSearch
          onChange={(ids) => set({ homeLoanAccountIds: ids.slice(0, MAX_FIRE_LINKED_ACCOUNTS) })}
        />
      </div>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('homeLoansMissing')}</p>
      {picked.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm text-gray-600 dark:text-gray-400">
          {linkedHomeLoans === null ? (
            <li>{t('homeLoansPending')}</li>
          ) : linkedHomeLoans.length === 0 ? (
            <li>{t('homeLoansPaid')}</li>
          ) : (
            linkedHomeLoans.map((loan) => (
              <li key={loan.id}>
                {t('homeLoanLine', {
                  name: loan.name,
                  balance: formatCurrency(loan.balance),
                  rate: formatPercent(loan.interestRate * 100),
                  repayment: formatCurrency(loan.repayment * loan.periodsPerYear),
                  offset: formatCurrency(loan.offsetBalance),
                })}
              </li>
            ))
          )}
        </ul>
      )}
      <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{t('homeLoansTyped')}</p>
      {inputs.mortgage === null ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('noMortgage')}</p>
          <Button variant="outline" size="sm" onClick={() => set({ mortgage: EMPTY_MORTGAGE })}>
            {t('addMortgage')}
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MoneyField
              label={t('mortgageBalance')}
              value={inputs.mortgage.balance}
              onChange={(v) => setMortgage({ balance: v })}
            />
            <PercentField
              label={t('mortgageRate')}
              value={inputs.mortgage.interestRate}
              onChange={(v) => setMortgage({ interestRate: v })}
            />
            <WholeField
              label={t('mortgageYears')}
              value={inputs.mortgage.yearsRemaining}
              min={0}
              max={50}
              onChange={(v) => setMortgage({ yearsRemaining: v === null ? 0 : v })}
            />
            <MoneyField
              label={t('mortgageExtra')}
              value={inputs.mortgage.extraAnnualRepayment}
              onChange={(v) => setMortgage({ extraAnnualRepayment: v })}
            />
          </div>
          <div className="mt-3">
            <Button variant="outline" size="sm" onClick={() => set({ mortgage: null })}>
              {t('removeMortgage')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
