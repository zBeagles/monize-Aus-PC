'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { returnMixIsComplete, returnMixTotal } from '@/lib/fire';
import { FireExtraTaxes } from './FireExtraTaxes';
import { FireMinimumWithdrawals } from './FireMinimumWithdrawals';
import { MoneyField, PercentField } from './FireFields';
import {
  FIRE_RETURN_MIX_KEYS,
  MAX_FIRE_TAX_BRACKETS,
  type FireCapitalGainsInputs,
  type FireInputs,
  type FireTaxBracket,
} from '@/types/fire';

interface FireTaxSectionProps {
  inputs: FireInputs;
  onChange: (inputs: FireInputs) => void;
  defaults: FireInputs;
}

/**
 * The owner's tax brackets, levy and super settings, and how the outside-super
 * return arrives. Every rule is the owner's to keep current.
 */
export function FireTaxSection({ inputs, onChange, defaults }: FireTaxSectionProps) {
  const t = useTranslations('fire.tax');
  const { formatPercent } = useNumberFormat();
  const set = (changes: Partial<FireInputs>) => onChange({ ...inputs, ...changes });
  const setBracket = (index: number, changes: Partial<FireTaxBracket>) =>
    set({ taxBrackets: inputs.taxBrackets.map((b, i) => (i === index ? { ...b, ...changes } : b)) });
  const accumulationRate = inputs.superAccumulationTaxRate ?? defaults.superAccumulationTaxRate;
  const cap = inputs.transferBalanceCap ?? defaults.transferBalanceCap;
  const gains = inputs.capitalGains ?? defaults.capitalGains;
  const setGains = (changes: Partial<FireCapitalGainsInputs>) =>
    gains && set({ capitalGains: { ...gains, ...changes } });
  const last = inputs.taxBrackets[inputs.taxBrackets.length - 1];

  return (
    <section className={`${CARD_CLASS} p-4`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('help')}</p>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <PercentField
          label={t('medicareLevyRate')}
          value={inputs.medicareLevyRate}
          onChange={(v) => set({ medicareLevyRate: v })}
        />
        <MoneyField
          label={t('concessionalCap')}
          value={inputs.concessionalCap}
          onChange={(v) => set({ concessionalCap: v })}
        />
        <PercentField
          label={t('contributionsTaxRate')}
          value={inputs.contributionsTaxRate}
          onChange={(v) => set({ contributionsTaxRate: v })}
        />
        {accumulationRate !== undefined && (
          <PercentField
            label={t('superAccumulationTaxRate')}
            value={accumulationRate}
            onChange={(v) => set({ superAccumulationTaxRate: v })}
          />
        )}
        <PercentField
          label={t('superEarningsTaxRate')}
          value={inputs.superEarningsTaxRate}
          onChange={(v) => set({ superEarningsTaxRate: v })}
        />
        {cap !== undefined && (
          <MoneyField
            label={t('transferBalanceCap')}
            value={cap}
            onChange={(v) => set({ transferBalanceCap: v })}
          />
        )}
        <PercentField
          label={t('frankingCreditRate')}
          value={inputs.frankingCreditRate}
          onChange={(v) => set({ frankingCreditRate: v })}
        />
      </div>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('superEarningsHelp')}</p>

      <FireMinimumWithdrawals inputs={inputs} onChange={onChange} defaults={defaults} />

      <h3 className="mt-6 text-sm font-medium text-gray-700 dark:text-gray-300">{t('gainsTitle')}</h3>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('gainsHelp')}</p>
      {gains && (
        <div className="mt-2 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <ToggleSwitch
            label={t('gainsIndexation')}
            checked={gains.indexationFrom2027}
            onChange={(indexationFrom2027) => setGains({ indexationFrom2027 })}
          />
          <span aria-hidden="true">{t('gainsIndexation')}</span>
        </div>
      )}
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <PercentField
          label={t('withdrawalGainShare')}
          value={inputs.withdrawalGainShare}
          onChange={(v) => set({ withdrawalGainShare: v })}
        />
        {gains?.indexationFrom2027 && (
          <PercentField
            label={t('gainsMinimumTaxRate')}
            value={gains.minimumTaxRate}
            onChange={(minimumTaxRate) => setGains({ minimumTaxRate })}
          />
        )}
      </div>

      <h3 className="mt-6 text-sm font-medium text-gray-700 dark:text-gray-300">{t('bracketsTitle')}</h3>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('bracketsHelp')}</p>
      <div className="mt-2 space-y-2">
        {inputs.taxBrackets.map((bracket, index) => (
          <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
            <MoneyField
              label={t('bracketThreshold', { number: index + 1 })}
              value={bracket.threshold}
              onChange={(v) => setBracket(index, { threshold: v })}
            />
            <PercentField
              label={t('bracketRate', { number: index + 1 })}
              value={bracket.rate}
              onChange={(v) => setBracket(index, { rate: v })}
            />
            <Button
              variant="ghost"
              size="sm"
              disabled={inputs.taxBrackets.length <= 1}
              onClick={() => set({ taxBrackets: inputs.taxBrackets.filter((_b, i) => i !== index) })}
              aria-label={t('removeBracket', { number: index + 1 })}
            >
              {t('remove')}
            </Button>
          </div>
        ))}
      </div>
      {inputs.taxBrackets.length < MAX_FIRE_TAX_BRACKETS && (
        <Button
          className="mt-2"
          variant="outline"
          size="sm"
          onClick={() =>
            set({ taxBrackets: [...inputs.taxBrackets, { threshold: last ? last.threshold : 0, rate: last ? last.rate : 0 }] })
          }
        >
          {t('addBracket')}
        </Button>
      )}

      <FireExtraTaxes inputs={inputs} onChange={onChange} defaults={defaults} />

      <h3 className="mt-6 text-sm font-medium text-gray-700 dark:text-gray-300">{t('mixTitle')}</h3>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('mixHelp')}</p>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {FIRE_RETURN_MIX_KEYS.map((key) => (
          <PercentField
            key={key}
            label={t(`mix.${key}`)}
            value={inputs.returnMix[key]}
            onChange={(v) => set({ returnMix: { ...inputs.returnMix, [key]: v } })}
          />
        ))}
      </div>
      {!returnMixIsComplete(inputs) && (
        <p className="mt-2 text-sm text-red-600 dark:text-red-400" role="alert">
          {t('mixIncomplete', { total: formatPercent(returnMixTotal(inputs) * 100) })}
        </p>
      )}
    </section>
  );
}
