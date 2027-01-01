'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { CARD_CLASS } from '@/components/ui/Card';
import type { FrolloAccount } from '@/app/import/frollo';
import { Account } from '@/types/account';
import { buildAccountDropdownOptions, formatAccountType, isInvestmentBrokerageAccount } from '@/lib/account-utils';

interface FrolloAccountsStepProps {
  frolloAccounts: FrolloAccount[];
  accounts: Account[];
  /** Earlier choices: account id, or '' for not imported. */
  saved: Record<string, string>;
  /** Skip rows already imported, by Frollo transaction id. */
  matchIds: boolean;
  onMatchIdsChange: (matchIds: boolean) => void;
  isLoading: boolean;
  onBack: () => void;
  /** Frollo account key to account id; an account left out is not imported. */
  onContinue: (choices: Record<string, string>) => void;
}

/** A shared (joint) account is left out: the import refuses it. */
const usableFor = (currency: string) => (a: Account) =>
  a.currencyCode === currency && !isInvestmentBrokerageAccount(a) && !a.isJoint;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The account saved for this Frollo account, else the one of the same name,
 * else none: a guess could post rows to the wrong account. A name only counts
 * when one account on each side has it.
 */
function initialChoice(
  frollo: FrolloAccount,
  all: FrolloAccount[],
  accounts: Account[],
  saved: Record<string, string>,
): string {
  const usable = usableFor(frollo.currency);
  const remembered = saved[frollo.key];
  if (remembered === '') return '';
  if (accounts.some((a) => a.id === remembered && usable(a))) return remembered;
  const namesakes = all.filter((f) => f.currency === frollo.currency && sameName(f.name, frollo.name));
  const matches = accounts.filter((a) => usable(a) && sameName(a.name, frollo.name));
  return namesakes.length === 1 && matches.length === 1 ? matches[0].id : '';
}

export function FrolloAccountsStep({
  frolloAccounts,
  accounts,
  saved,
  matchIds,
  onMatchIdsChange,
  isLoading,
  onBack,
  onContinue,
}: FrolloAccountsStepProps) {
  const t = useTranslations('import');
  const tc = useTranslations('common');
  const [picked, setPicked] = useState<Record<string, string>>({});

  const choices = Object.fromEntries(
    frolloAccounts.map((f) => [f.key, picked[f.key] ?? initialChoice(f, frolloAccounts, accounts, saved)]),
  );
  const chosenCount = Object.values(choices).filter(Boolean).length;

  const optionsFor = (currency: string) => [
    { value: '', label: t('frollo.skip') },
    ...buildAccountDropdownOptions(
      accounts,
      usableFor(currency),
      (a) => `${a.name} (${formatAccountType(a.accountType, tc)})`,
    ),
  ];

  return (
    <div className="max-w-3xl mx-auto">
      <div className={`${CARD_CLASS} p-6`}>
        <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-2">{t('frollo.title')}</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{t('frollo.intro')}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                <th className="py-2 pr-4 font-medium">{t('frollo.frolloAccount')}</th>
                <th className="py-2 pr-4 font-medium text-right">{t('frollo.rows')}</th>
                <th className="py-2 font-medium">{t('frollo.importInto')}</th>
              </tr>
            </thead>
            <tbody>
              {frolloAccounts.map((f) => (
                <tr key={f.key} className="border-b border-gray-100 dark:border-gray-800">
                  <td className="py-2 pr-4">
                    <div className="text-gray-900 dark:text-gray-100">{f.name || f.number}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {[f.provider, f.number, f.currency].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td className="py-2 pr-4 text-right text-gray-900 dark:text-gray-100">{f.rows.length}</td>
                  <td className="py-2">
                    <Select
                      aria-label={t('frollo.importIntoFor', { name: f.name || f.number })}
                      options={optionsFor(f.currency)}
                      value={choices[f.key]}
                      onChange={(e) => setPicked((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{t('frollo.missingAccount')}</p>
        <label className="mt-4 flex items-start gap-2 text-sm text-gray-900 dark:text-gray-100">
          <input
            type="checkbox"
            className="mt-0.5 rounded border-gray-300 dark:border-gray-600"
            checked={matchIds}
            onChange={(e) => onMatchIdsChange(e.target.checked)}
          />
          <span>
            {t('frollo.matchIds')}
            <span className="block text-xs text-gray-500 dark:text-gray-400">{t('frollo.matchIdsHelp')}</span>
          </span>
        </label>
        <div className="mt-6 flex justify-between">
          <Button variant="outline" onClick={onBack}>{t('navigation.back')}</Button>
          <Button onClick={() =>
              // Only a choice made, or already saved, is remembered: an account
              // with no match yet must be matched again once it exists.
              onContinue(
                Object.fromEntries(
                  Object.entries(choices).filter(([key, id]) => id !== '' || picked[key] === '' || saved[key] === ''),
                ),
              )
            } disabled={chosenCount === 0 || isLoading} isLoading={isLoading}>
            {t('navigation.next')}
          </Button>
        </div>
      </div>
    </div>
  );
}
