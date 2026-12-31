'use client';

import { useId, useState } from 'react';
import { ChevronDownIcon } from '@heroicons/react/24/outline';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { FirePensionAssets } from './FirePensionAssets';
import { MoneyField, PercentField, WholeField } from './FireFields';
import type { Account } from '@/types/account';
import type { SuperannuationFund } from '@/types/superannuation';
import type { FireAgePensionInputs, FireAgePensionLimits, FireInputs } from '@/types/fire';

interface FireAgePensionSectionProps {
  inputs: FireInputs;
  onChange: (inputs: FireInputs) => void;
  /** The server's defaults: the rates and thresholds the reset goes back to. */
  defaults: FireInputs;
  /** The owner's Monize accounts to pick from; null when they could not be loaded. */
  accounts: Account[] | null;
  /** What the accounts picked as other assets come to, from the last projection; null while unknown. */
  linkedOtherAssets: number | null;
  /** Super funds, whose accounts are picked under People instead. */
  superFunds: SuperannuationFund[];
}

const LIMIT_KEYS: ReadonlyArray<keyof FireAgePensionLimits> = [
  'maximumRate',
  'assetsFreeHomeowner',
  'assetsFreeNonHomeowner',
  'incomeFree',
  'deemingThreshold',
];

/**
 * The Age Pension: whether to count it, what the household owns that decides
 * the test it faces, and, folded away, every rate and threshold behind it.
 */
export function FireAgePensionSection({
  inputs,
  onChange,
  defaults,
  accounts,
  linkedOtherAssets,
  superFunds,
}: FireAgePensionSectionProps) {
  const t = useTranslations('fire.agePension');
  const [open, setOpen] = useState(false);
  const contentId = useId();
  const pension = inputs.agePension ?? defaults.agePension;
  if (!pension) return null;
  const set = (changes: Partial<FireAgePensionInputs>) =>
    onChange({ ...inputs, agePension: { ...pension, ...changes } });
  // One person is tested on the single figures and two on the couple's; only
  // the set in use is shown.
  const household = inputs.people.length > 1 ? 'couple' : 'single';
  const limits = pension[household];
  const reset = () => {
    if (!defaults.agePension) return;
    const { applies, homeowner, otherAssets } = pension;
    // `set` keeps the picked accounts: the defaults do not name any.
    set({ ...defaults.agePension, applies, homeowner, otherAssets });
  };

  return (
    <section className={`${CARD_CLASS} p-4`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('help')}</p>
      <div className="mt-3 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
        <ToggleSwitch label={t('applies')} checked={pension.applies} onChange={(applies) => set({ applies })} />
        <span aria-hidden="true">{t('applies')}</span>
      </div>
      {pension.applies && (
        <>
          <FirePensionAssets
            inputs={inputs}
            pension={pension}
            onChange={set}
            accounts={accounts}
            linkedOtherAssets={linkedOtherAssets}
            superFunds={superFunds}
          />

          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={contentId}
            className="mt-4 inline-flex min-h-8 items-center gap-1 rounded text-sm font-medium text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-400"
          >
            {open ? t('hideThresholds') : t('showThresholds')}
            <ChevronDownIcon
              aria-hidden="true"
              className={`h-4 w-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            />
          </button>
          <div id={contentId} hidden={!open}>
            {open && (
              <>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                  {t(household === 'couple' ? 'thresholdsHelpCouple' : 'thresholdsHelpSingle')}
                </p>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <WholeField
                    label={t('qualifyingAge')}
                    value={pension.qualifyingAge}
                    min={50}
                    max={100}
                    onChange={(age) => age !== null && set({ qualifyingAge: age })}
                  />
                  {LIMIT_KEYS.map((key) => (
                    <MoneyField
                      key={key}
                      label={t(`limits.${key}`)}
                      value={limits[key]}
                      onChange={(v) => set({ [household]: { ...limits, [key]: v } })}
                    />
                  ))}
                  <MoneyField
                    label={t('workBonus')}
                    value={pension.workBonus}
                    onChange={(workBonus) => set({ workBonus })}
                  />
                  <PercentField
                    label={t('assetsTaper')}
                    value={pension.assetsTaper}
                    onChange={(assetsTaper) => set({ assetsTaper })}
                  />
                  <PercentField
                    label={t('incomeTaper')}
                    value={pension.incomeTaper}
                    onChange={(incomeTaper) => set({ incomeTaper })}
                  />
                  <PercentField
                    label={t('deemingLowerRate')}
                    value={pension.deemingLowerRate}
                    onChange={(deemingLowerRate) => set({ deemingLowerRate })}
                  />
                  <PercentField
                    label={t('deemingUpperRate')}
                    value={pension.deemingUpperRate}
                    onChange={(deemingUpperRate) => set({ deemingUpperRate })}
                  />
                </div>
                <Button className="mt-3" variant="outline" size="sm" onClick={reset}>
                  {t('reset')}
                </Button>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
