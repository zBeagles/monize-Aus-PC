'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { DateInput } from '@/components/ui/DateInput';
import { NumericInput } from '@/components/ui/NumericInput';
import { Select } from '@/components/ui/Select';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { entryDecimalPlaces } from '@/lib/format';
import { superannuationApi } from '@/lib/superannuation';
import type { Account } from '@/types/account';
import type { SuperOption, SuperOptionSplit, SuperOptionSwitch } from '@/types/superannuation';

interface SharedProps {
  account: Account;
  options: SuperOption[];
  busy: boolean;
  /** Runs one write, reports it and reloads; false when it was refused. */
  run: (action: () => Promise<unknown>) => Promise<boolean>;
}

const HEADING = 'text-sm font-semibold text-gray-900 dark:text-gray-100';
const NOTE = 'text-sm text-gray-600 dark:text-gray-400';

/** How new money is shared between the options from a date. */
export function SuperOptionSplitForm({
  account,
  options,
  splits,
  busy,
  run,
}: SharedProps & { splits: SuperOptionSplit[] }) {
  const t = useTranslations('taxes.superannuation');
  const { formatDate } = useDateFormat();
  const { formatPercent } = useNumberFormat();
  const today = useFinancialToday();
  const [date, setDate] = useState(today);
  const [percents, setPercents] = useState<Record<string, number>>({});
  const nameOf = new Map(options.map((o) => [o.id, o.name]));
  const dates = [...new Set(splits.map((s) => s.effectiveDate))];
  const shares = options.map((o) => ({ optionId: o.id, percent: percents[o.id] ?? 0 })).filter((s) => s.percent > 0);
  const total = shares.reduce((sum, s) => sum + Math.round(s.percent * 100), 0);

  return (
    <div className="space-y-2">
      <h3 className={HEADING}>{t('options.splitTitle')}</h3>
      {dates.length === 0 && <p className={NOTE}>{t('options.splitNone')}</p>}
      {dates.map((d) => (
        <div key={d} className="flex flex-wrap items-center gap-2">
          <p className={NOTE}>
            {t('options.splitCurrent', {
              date: formatDate(d),
              shares: splits
                .filter((s) => s.effectiveDate === d)
                .map((s) => `${nameOf.get(s.optionId) ?? ''} ${formatPercent(s.percent)}`)
                .join(', '),
            })}
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            aria-label={t('options.deleteSplit', { date: formatDate(d) })}
            onClick={() => run(() => superannuationApi.deleteSplit(account.id, d))}
          >
            {t('options.deleteSwitch')}
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full sm:w-48">
          <DateInput label={t('options.splitDate')} value={date} onDateChange={setDate} />
        </div>
        {options.map((o) => (
          <div key={o.id} className="w-full sm:w-44">
            <NumericInput
              id={`super-split-${o.id}`}
              label={t('options.splitPercent', { name: o.name })}
              decimalPlaces={2}
              value={percents[o.id]}
              onChange={(value) => setPercents((p) => ({ ...p, [o.id]: value ?? 0 }))}
            />
          </div>
        ))}
        <Button
          variant="outline"
          disabled={busy || !date || total !== 10000}
          onClick={() => run(() => superannuationApi.setSplit(account.id, date, shares))}
        >
          {t('options.splitSave')}
        </Button>
      </div>
    </div>
  );
}

/** Moving money from one option to another. */
export function SuperOptionSwitchForm({
  account,
  options,
  switches,
  busy,
  run,
}: SharedProps & { switches: SuperOptionSwitch[] }) {
  const t = useTranslations('taxes.superannuation');
  const { formatDate } = useDateFormat();
  const { formatCurrency } = useNumberFormat();
  const today = useFinancialToday();
  const [date, setDate] = useState(today);
  const [fromOptionId, setFrom] = useState('');
  const [toOptionId, setTo] = useState('');
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const nameOf = new Map(options.map((o) => [o.id, o.name]));
  const choices = [{ value: '', label: t('options.choose') }, ...options.map((o) => ({ value: o.id, label: o.name }))];
  const ready = !!date && !!fromOptionId && !!toOptionId && fromOptionId !== toOptionId && !!amount;

  return (
    <div className="space-y-2">
      <h3 className={HEADING}>{t('options.switchTitle')}</h3>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full sm:w-48">
          <DateInput label={t('options.switchDate')} value={date} onDateChange={setDate} />
        </div>
        <div className="w-full sm:w-48">
          <Select
            id={`super-switch-from-${account.id}`}
            label={t('options.from')}
            options={choices}
            value={fromOptionId}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="w-full sm:w-48">
          <Select
            id={`super-switch-to-${account.id}`}
            label={t('options.to')}
            options={choices}
            value={toOptionId}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
        <div className="w-full sm:w-48">
          <CurrencyInput
            id={`super-switch-amount-${account.id}`}
            label={t('options.amount')}
            decimalPlaces={entryDecimalPlaces(account.currencyCode)}
            allowNegative={false}
            value={amount}
            onChange={setAmount}
          />
        </div>
        <Button
          variant="outline"
          disabled={busy || !ready}
          onClick={async () => {
            const done = await run(() =>
              superannuationApi.createSwitch(account.id, {
                date,
                fromOptionId,
                toOptionId,
                amount: amount as number,
              }),
            );
            if (done) setAmount(undefined);
          }}
        >
          {t('options.switch')}
        </Button>
      </div>
      {switches.map((s) => (
        <div key={s.id} className="flex flex-wrap items-center gap-2">
          <span className={NOTE}>
            {t('options.switchRow', {
              date: formatDate(s.date),
              amount: formatCurrency(s.amount, account.currencyCode),
              from: nameOf.get(s.fromOptionId) ?? '',
              to: nameOf.get(s.toOptionId) ?? '',
            })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => run(() => superannuationApi.deleteSwitch(account.id, s.id))}
          >
            {t('options.deleteSwitch')}
          </Button>
        </div>
      ))}
    </div>
  );
}
