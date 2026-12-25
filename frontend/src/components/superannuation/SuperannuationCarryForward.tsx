'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { getErrorMessage } from '@/lib/errors';
import { sumMoney } from '@/lib/format';
import { createLogger } from '@/lib/logger';
import { superannuationApi } from '@/lib/superannuation';
import type { SuperCarryInput, SuperCarryPerson } from '@/types/superannuation';

const logger = createLogger('SuperannuationCarryForward');

interface SuperannuationCarryForwardProps {
  financialYear: number;
  currencyCode: string;
  person: SuperCarryPerson;
  /** Null when there is only the one group, which needs no name. */
  ownerName: string | null;
  /** The recorded balance on the 30 June before the year, when all are known. */
  recordedBalance: number | null;
  onSaved: () => void;
}

/**
 * One person's unused concessional cap from earlier years
 * (docs/specs/super-carry-forward-and-division-293.md). Mounted afresh when the
 * year or the stored figures change, so its inputs start from them.
 */
export function SuperannuationCarryForward({
  financialYear,
  currencyCode,
  person,
  ownerName,
  recordedBalance,
  onSaved,
}: SuperannuationCarryForwardProps) {
  const t = useTranslations('taxes.superannuation.carry');
  const { formatCurrency } = useNumberFormat();
  const money = (value: number) => formatCurrency(value, currencyCode);
  const [balance, setBalance] = useState(person.balance ?? undefined);
  const [stated, setStated] = useState<Record<number, number | undefined>>(() =>
    Object.fromEntries(
      person.years.map((y) => [y.financialYear, y.stated ?? undefined]),
    ),
  );
  const [isSaving, setIsSaving] = useState(false);

  const changes = (): SuperCarryInput[] => {
    const base = { householdMemberId: person.householdMemberId };
    const list: SuperCarryInput[] = [];
    if ((balance ?? null) !== person.balance) {
      list.push({ ...base, kind: 'balance', financialYear, amount: balance ?? null });
    }
    for (const y of person.years) {
      const next = stated[y.financialYear] ?? null;
      if (next !== y.stated) {
        list.push({ ...base, kind: 'contributions', financialYear: y.financialYear, amount: next });
      }
    }
    return list;
  };

  const save = async () => {
    setIsSaving(true);
    try {
      // One at a time: each write locks the same stored row.
      for (const change of changes()) {
        await superannuationApi.setCarryForward(change);
      }
      toast.success(t('saved'));
      onSaved();
    } catch (error) {
      toast.error(getErrorMessage(error, t('saveFailed')));
      logger.error(error);
    } finally {
      setIsSaving(false);
    }
  };

  const yearName = (year: number) => t('yearName', { year });

  return (
    <form
      className={`${CARD_CLASS} p-6 space-y-4`}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
        {ownerName === null ? t('heading') : t('headingFor', { name: ownerName })}
      </h3>
      <p className="text-sm font-medium text-gray-900 dark:text-gray-100" role="status">
        {person.availableCap !== null
          ? t('available', { amount: money(person.availableCap) })
          : person.eligible === null && person.carried !== null
            ? t('needsBalance', {
                year: financialYear - 1,
                withCarried: money(sumMoney([person.cap, person.carried], 2)),
                cap: money(person.cap),
              })
            : t('availableUnknown', { cap: money(person.cap) })}
      </p>
      {person.balanceNeeded.map((year) => (
        <p key={year} className="text-sm text-amber-700 dark:text-amber-400">
          {t('pastBalanceNeeded', { year: yearName(year), date: year - 1 })}
        </p>
      ))}
      {person.eligible === false && (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('notEligible')}</p>
      )}
      {person.carried === null && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {t('unknownYears', { amount: money(person.knownCarried) })}
        </p>
      )}
      <CurrencyInput
        label={t('balance', { year: financialYear - 1 })}
        allowNegative={false}
        value={balance}
        onChange={setBalance}
      />
      {recordedBalance !== null && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t('recordedBalance', { amount: money(recordedBalance) })}
        </p>
      )}
      <p className="text-sm text-gray-500 dark:text-gray-400">{t('contributionsHelp')}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {person.years.map((y) => (
          <div key={y.financialYear}>
            <CurrencyInput
              label={t('contributionsFor', { year: yearName(y.financialYear) })}
              allowNegative={false}
              value={stated[y.financialYear]}
              onChange={(v) => setStated((prev) => ({ ...prev, [y.financialYear]: v }))}
            />
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {y.unused === null ? t('notKnown') : t('unusedLeft', { amount: money(y.unused) })}
            </p>
          </div>
        ))}
      </div>
      <Button type="submit" isLoading={isSaving} disabled={changes().length === 0}>
        {t('save')}
      </Button>
    </form>
  );
}
