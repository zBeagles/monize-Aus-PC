'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { MAX_FIRE_ONE_OFFS, MAX_FIRE_PART_TIME_YEARS, type FireInputs, type FireOneOffAmount } from '@/types/fire';
import { MoneyField, WholeField } from './FireFields';

interface FireLifeStagesProps {
  inputs: FireInputs;
  onChange: (inputs: FireInputs) => void;
  /** The first projected year, where a new one-off amount starts. */
  startYear: number;
}

/**
 * Part-time work after full-time work stops, and money received once. Both
 * belong to the scenario, so the projection counts them too.
 */
export function FireLifeStages({ inputs, onChange, startYear }: FireLifeStagesProps) {
  const t = useTranslations('fire.lifeStages');
  const oneOffs = inputs.oneOffAmounts ?? [];
  const setOneOffs = (oneOffAmounts: FireOneOffAmount[]) => onChange({ ...inputs, oneOffAmounts });
  const setOneOff = (index: number, changes: Partial<FireOneOffAmount>) =>
    setOneOffs(oneOffs.map((o, i) => (i === index ? { ...o, ...changes } : o)));

  return (
    <section className={`${CARD_CLASS} p-4`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('help')}</p>

      <h3 className="mt-4 text-sm font-medium text-gray-700 dark:text-gray-300">{t('partTime')}</h3>
      <div className="mt-2 grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <WholeField
          label={t('partTimeYears')}
          value={inputs.partTimeYears ?? 0}
          min={0}
          max={MAX_FIRE_PART_TIME_YEARS}
          onChange={(v) => onChange({ ...inputs, partTimeYears: v === null ? 0 : v })}
        />
        {inputs.people.map((person, index) => (
          <MoneyField
            key={index}
            label={
              inputs.people.length < 2
                ? t('partTimeSalary')
                : t('partTimeSalaryFor', { name: person.name || t('personFallback', { number: index + 1 }) })
            }
            value={person.partTimeSalary ?? 0}
            onChange={(partTimeSalary) =>
              onChange({
                ...inputs,
                people: inputs.people.map((p, i) => (i === index ? { ...p, partTimeSalary } : p)),
              })
            }
          />
        ))}
      </div>
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('partTimeHelp')}</p>

      <h3 className="mt-4 text-sm font-medium text-gray-700 dark:text-gray-300">{t('oneOffs')}</h3>
      {oneOffs.length > 0 && (
        <ul className="mt-2 space-y-4">
          {oneOffs.map((oneOff, index) => (
            <li key={index} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                id={`fire-one-off-${index}-label`}
                label={t('label')}
                value={oneOff.label}
                maxLength={100}
                onChange={(e) => setOneOff(index, { label: e.target.value })}
              />
              <WholeField
                label={t('year')}
                value={oneOff.year}
                min={1900}
                max={2200}
                onChange={(v) => setOneOff(index, { year: v === null ? startYear : v })}
              />
              <MoneyField label={t('amount')} value={oneOff.amount} onChange={(amount) => setOneOff(index, { amount })} />
              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setOneOffs(oneOffs.filter((_o, i) => i !== index))}
                  aria-label={t('removeOne', { label: oneOff.label || t('untitled') })}
                >
                  {t('remove')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {oneOffs.length < MAX_FIRE_ONE_OFFS && (
        <Button
          className="mt-3"
          variant="outline"
          size="sm"
          onClick={() => setOneOffs([...oneOffs, { label: '', year: startYear, amount: 0 }])}
        >
          {t('add')}
        </Button>
      )}
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('oneOffsHelp')}</p>
    </section>
  );
}
