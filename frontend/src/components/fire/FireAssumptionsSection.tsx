'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { BoundedPercentField, MoneyField, PercentField, WholeField } from './FireFields';
import { FireSpendingFill } from './FireSpendingFill';
import type { FireInputs, FireMortgageInputs } from '@/types/fire';

interface FireAssumptionsSectionProps {
  inputs: FireInputs;
  onChange: (inputs: FireInputs) => void;
  /** The server's defaults: the rate a scenario without one is worked out at. */
  defaults: FireInputs;
}

const EMPTY_MORTGAGE: FireMortgageInputs = {
  balance: 0,
  interestRate: 0.06,
  yearsRemaining: 25,
  extraAnnualRepayment: 0,
};

/** Household spending, the mortgage, inflation and the three growth rates. */
export function FireAssumptionsSection({ inputs, onChange, defaults }: FireAssumptionsSectionProps) {
  const t = useTranslations('fire.assumptions');
  const set = (changes: Partial<FireInputs>) => onChange({ ...inputs, ...changes });
  const withdrawalRate = inputs.safeWithdrawalRate ?? defaults.safeWithdrawalRate;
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
        hasMortgage={inputs.mortgage !== null}
        onUse={(annualExpenses) => set({ annualExpenses })}
      />

      {withdrawalRate !== undefined && (
        <>
          <h3 className="mt-6 text-sm font-medium text-gray-700 dark:text-gray-300">{t('withdrawalTitle')}</h3>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('withdrawalHelp')}</p>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <BoundedPercentField
              label={t('safeWithdrawalRate')}
              value={withdrawalRate}
              min={1}
              max={10}
              onChange={(v) => set({ safeWithdrawalRate: v })}
            />
          </div>
        </>
      )}

      <h3 className="mt-6 text-sm font-medium text-gray-700 dark:text-gray-300">{t('mortgageTitle')}</h3>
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
