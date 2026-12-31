'use client';

import { useTranslations } from 'next-intl';
import { MultiSelect } from '@/components/ui/MultiSelect';
import { Select } from '@/components/ui/Select';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { accountsInUse } from '@/lib/fire';
import { isLiabilityAccountType, type Account, type AccountType } from '@/types/account';
import { MoneyField } from './FireFields';
import { accountOptions, boxFilter, fundAccountIds } from './FirePeopleSection';
import type { SuperannuationFund } from '@/types/superannuation';
import { MAX_FIRE_LINKED_ACCOUNTS, type FireAgePensionInputs, type FireInputs } from '@/types/fire';

interface FirePensionAssetsProps {
  inputs: FireInputs;
  pension: FireAgePensionInputs;
  onChange: (changes: Partial<FireAgePensionInputs>) => void;
  /** The owner's Monize accounts; null when they could not be loaded. */
  accounts: Account[] | null;
  /** What the accounts picked as other assets come to; null while unknown. */
  linkedOtherAssets: number | null;
  superFunds: SuperannuationFund[];
}

const isProperty = (type: AccountType): boolean => type === 'ASSET' || type === 'OTHER';
const isMoney = (type: AccountType): boolean =>
  type === 'CHEQUING' || type === 'SAVINGS' || type === 'CASH' || type === 'INVESTMENT' || type === 'CRYPTO';
const isOwing = (type: AccountType): boolean => type === 'LOAN' || type === 'MORTGAGE' || type === 'LINE_OF_CREDIT';
/** More names than this and the note says how many others there are. */
const NAMES_SHOWN = 8;

/**
 * What the household owns, for the Age Pension's assets test: the main home and
 * anything else it leaves out, and what it counts beyond the plan's own money.
 */
export function FirePensionAssets({ inputs, pension, onChange, accounts, linkedOtherAssets, superFunds }: FirePensionAssetsProps) {
  const t = useTranslations('fire.agePension.assets');
  const { formatCurrency } = useNumberFormat();
  const taken = accountsInUse(inputs);
  const home = pension.homeAccountId ?? '';
  const exempt = pension.exemptAccountIds ?? [];
  const counted = pension.otherAssetAccountIds ?? [];
  // What another box holds is not offered here: an account counts once.
  const { fundIds, cashIds } = fundAccountIds(superFunds);
  // A super fund is assessed by its owner's age, so it is picked under People.
  const outsideSuper = boxFilter('nonSuper', fundIds, cashIds);
  const optionsFor = (
    picked: string[],
    offered?: (type: AccountType) => boolean,
    inBox?: (account: Account) => boolean,
  ) =>
    accountOptions(accounts ?? [], picked, t('accountMissing'), offered, inBox).filter(
      (o) => picked.includes(o.value) || !taken.has(o.value),
    );
  const unpicked = (accounts ?? []).filter((a) => !a.isClosed && !taken.has(a.id));
  // Money belongs with the plan's investments, a loan only with what it is
  // secured on: each kind left out needs its own advice.
  const notes = [
    { key: 'unplacedProperty', left: unpicked.filter((a) => isProperty(a.accountType)) },
    {
      key: 'unplacedMoney',
      left: unpicked.filter((a) => !isProperty(a.accountType) && !isLiabilityAccountType(a.accountType)),
    },
    { key: 'unplacedLoans', left: counted.length > 0 ? unpicked.filter((a) => isOwing(a.accountType)) : [] },
  ].filter(({ left }) => left.length > 0);
  const placeholder = accounts ? t('nonePicked') : t('accountsUnavailable');

  return (
    <>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Select
          label={t('home')}
          value={home}
          disabled={!accounts}
          options={[{ value: '', label: placeholder }, ...optionsFor(home ? [home] : [], isProperty)]}
          onChange={(e) => onChange({ homeAccountId: e.target.value || null })}
        />
        <MultiSelect
          label={t('exempt')}
          placeholder={placeholder}
          options={optionsFor(exempt)}
          value={exempt}
          disabled={!accounts}
          showSearch
          onChange={(ids) => onChange({ exemptAccountIds: ids.slice(0, MAX_FIRE_LINKED_ACCOUNTS) })}
        />
        <div>
          <MultiSelect
            label={t('counted')}
            placeholder={placeholder}
            options={optionsFor(counted, (type) => isProperty(type) || isMoney(type) || isOwing(type), outsideSuper)}
            value={counted}
            disabled={!accounts}
            showSearch
            onChange={(ids) => onChange({ otherAssetAccountIds: ids.slice(0, MAX_FIRE_LINKED_ACCOUNTS) })}
          />
          {counted.length > 0 && (
            <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
              {linkedOtherAssets === null
                ? t('linkedPending')
                : t('linkedValue', { amount: formatCurrency(linkedOtherAssets) })}
            </p>
          )}
        </div>
        <MoneyField
          label={t('typed')}
          value={pension.otherAssets}
          onChange={(otherAssets) => onChange({ otherAssets })}
        />
      </div>
      {!home && (
        <div className="mt-3 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <ToggleSwitch
            label={t('homeowner')}
            checked={pension.homeowner}
            onChange={(homeowner) => onChange({ homeowner })}
          />
          <span aria-hidden="true">{t('homeowner')}</span>
        </div>
      )}
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('help')}</p>
      {notes.map(({ key, left }) => (
        <p key={key} className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          {t(key, {
            names: left
              .slice(0, NAMES_SHOWN)
              .map((a) => a.name)
              .join(', '),
            more: Math.max(0, left.length - NAMES_SHOWN),
          })}
        </p>
      ))}
    </>
  );
}
