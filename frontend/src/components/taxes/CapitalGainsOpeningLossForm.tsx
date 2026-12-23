'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import type { CapitalGains } from '@/types/capital-gains';

interface CapitalGainsOpeningLossFormProps {
  result: CapitalGains;
  isSaving: boolean;
  onSave: (amount: number | null) => void;
}

/**
 * The unused losses carried into the year shown, from the last return. Mounted
 * afresh for each year and person, so its value starts from theirs.
 */
export function CapitalGainsOpeningLossForm({ result, isSaving, onSave }: CapitalGainsOpeningLossFormProps) {
  const t = useTranslations('taxes.capitalGains.openingLoss');
  const { formatCurrency } = useNumberFormat();
  const { openingLoss, unassignedOpeningLoss, financialYear } = result;
  const statedHere = openingLoss?.financialYear === financialYear;
  const [amount, setAmount] = useState<number | undefined>(statedHere ? openingLoss.amount : undefined);

  return (
    <form
      className={`${CARD_CLASS} p-6 space-y-3`}
      onSubmit={(e) => {
        e.preventDefault();
        onSave(amount ?? null);
      }}
    >
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('heading')}</h2>
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('help', { year: financialYear })}</p>
      {openingLoss && !statedHere && (
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {t('statedElsewhere', { stated: openingLoss.financialYear, year: financialYear })}
        </p>
      )}
      {unassignedOpeningLoss && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {t('unassigned', {
            amount: formatCurrency(unassignedOpeningLoss.amount, 'AUD'),
            stated: unassignedOpeningLoss.financialYear,
          })}
        </p>
      )}
      <CurrencyInput
        label={t('amount', { year: financialYear })}
        allowNegative={false}
        value={amount}
        onChange={setAmount}
      />
      <Button type="submit" isLoading={isSaving} disabled={amount === undefined && !statedHere}>
        {t('save')}
      </Button>
    </form>
  );
}
