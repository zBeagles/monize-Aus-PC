'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { DateInput } from '@/components/ui/DateInput';
import { EmptyState } from '@/components/ui/EmptyState';
import { TABLE_BODY_CLASS } from '@/components/ui/Table';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { AccountOwnerSelect } from '@/components/accounts/AccountOwnerSelect';
import { SuperOptionsPanel } from '@/components/superannuation/SuperOptionsPanel';
import { SuperannuationStatementForm } from '@/components/superannuation/SuperannuationStatementForm';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { accountsApi } from '@/lib/accounts';
import { getErrorMessage } from '@/lib/errors';
import { superannuationApi } from '@/lib/superannuation';
import type { Account } from '@/types/account';
import type { HouseholdMember } from '@/types/household-member';
import type { SuperannuationFund, SuperTrackingMethod } from '@/types/superannuation';

/**
 * The investment accounts a fund can be: the brokerage half of a pair or a
 * standalone investment account. A cash half is the same fund as its
 * brokerage, so it is not offered separately.
 */
export function fundCandidates(accounts: Account[]): Account[] {
  return accounts.filter(
    (a) => a.accountType === 'INVESTMENT' && a.accountSubType !== 'INVESTMENT_CASH' && !a.isClosed,
  );
}

interface FundRowProps {
  account: Account;
  fund: SuperannuationFund | undefined;
  members: HouseholdMember[];
  onChanged: () => void;
}

function FundRow({ account, fund, members, onChanged }: FundRowProps) {
  const t = useTranslations('taxes.superannuation');
  const [date, setDate] = useState(fund?.preservationDate ?? '');
  const [fundName, setFundName] = useState(fund?.fundName ?? '');
  const [method, setMethod] = useState<SuperTrackingMethod>(fund?.trackingMethod ?? 'units');
  const unchanged =
    fund !== undefined &&
    (date || null) === fund.preservationDate &&
    (fundName.trim() || null) === (fund.fundName ?? null) &&
    method === (fund.trackingMethod ?? 'units');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      toast.success(t('toasts.fundSaved'));
      onChanged();
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.fundSaveFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="py-3 space-y-3">
      <div className="flex items-center gap-3">
        {fund?.detected !== true && (
          <ToggleSwitch
            checked={fund !== undefined}
            disabled={busy}
            label={t('accounts.toggle', { name: account.name })}
            onChange={(next) =>
              run(() =>
                next
                  ? superannuationApi.upsertFund(account.id, date || null)
                  : superannuationApi.removeFund(account.id),
              )
            }
          />
        )}
        <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{account.name}</span>
        {fund?.detected && (
          <span className="text-xs text-gray-500 dark:text-gray-400">{t('accounts.autoDetected')}</span>
        )}
      </div>
      {fund && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-full sm:w-56">
            <Input
              id={`fund-name-${account.id}`}
              label={t('accounts.fundName')}
              aria-label={t('accounts.fundNameOf', { name: account.name })}
              maxLength={100}
              value={fundName}
              onChange={(e) => setFundName(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-56">
            <Select
              id={`fund-method-${account.id}`}
              label={t('accounts.method')}
              aria-label={t('accounts.methodOf', { name: account.name })}
              value={method}
              onChange={(e) => setMethod(e.target.value as SuperTrackingMethod)}
              options={[
                { value: 'units', label: t('accounts.methodUnits') },
                { value: 'balance', label: t('accounts.methodBalance') },
              ]}
            />
          </div>
          <AccountOwnerSelect
            id={`fund-owner-${account.id}`}
            members={members}
            value={account.householdMemberId ?? ''}
            disabled={busy}
            aria-label={t('accounts.owner', { name: account.name })}
            onChange={(e) =>
              run(() => accountsApi.update(account.id, { householdMemberId: e.target.value || null }))
            }
          />
          <DateInput
            label={t('accounts.preservationDate')}
            help={t('accounts.preservationDateHelp')}
            value={date}
            onDateChange={setDate}
          />
          <Button
            variant="outline"
            disabled={busy || unchanged}
            onClick={() =>
              run(() =>
                superannuationApi.upsertFund(account.id, date || null, {
                  fundName: fundName.trim() || null,
                  trackingMethod: method,
                }),
              )
            }
          >
            {t('accounts.saveDate')}
          </Button>
        </div>
      )}
      {fund && !fund.detected && <SuperOptionsPanel account={account} fund={fund} onChanged={onChanged} />}
      {fund?.detected && fund.trackingMethod === 'balance' && (
        <SuperannuationStatementForm account={account} onRecorded={onChanged} />
      )}
    </li>
  );
}

interface SuperannuationFundAccountsProps {
  accounts: Account[];
  funds: SuperannuationFund[];
  /** The household's people; an owner picker shows once there is one. */
  members?: HouseholdMember[];
  onChanged: () => void;
}

/** Which investment accounts are super funds, and when each can be reached. */
export function SuperannuationFundAccounts({
  accounts,
  funds,
  members = [],
  onChanged,
}: SuperannuationFundAccountsProps) {
  const t = useTranslations('taxes.superannuation');
  const candidates = fundCandidates(accounts);
  const byAccount = new Map(funds.map((f) => [f.accountId, f]));
  const rowFor = (account: Account) => (
    <FundRow
      key={[
        account.id,
        byAccount.get(account.id)?.preservationDate,
        byAccount.get(account.id)?.fundName,
        byAccount.get(account.id)?.trackingMethod,
      ].join(':')}
      account={account}
      fund={byAccount.get(account.id)}
      members={members}
      onChanged={onChanged}
    />
  );
  // Accounts that are funds (saved, or holding a Super Fund security) are listed
  // first; every other investment account is turned on from the list at the bottom.
  const funded = candidates.filter((a) => byAccount.has(a.id));
  const unfunded = candidates.filter((a) => !byAccount.has(a.id));
  return (
    <section className={`${CARD_CLASS} p-4`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('accounts.title')}</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('accounts.help')}</p>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        {members.length > 0 ? t('accounts.ownerHelp') : t('accounts.noPeopleHelp')}
      </p>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('accounts.investmentsHelp')}</p>
      {candidates.length === 0 ? (
        <EmptyState title={t('accounts.emptyTitle')} description={t('accounts.emptyBody')} />
      ) : (
        <>
          {funded.length > 0 && <ul className={`mt-2 ${TABLE_BODY_CLASS}`}>{funded.map(rowFor)}</ul>}
          {unfunded.length > 0 && (
            <details className="mt-4 rounded-md border border-gray-200 p-3 dark:border-gray-700">
              <summary className="cursor-pointer text-sm font-medium text-gray-900 dark:text-gray-100">
                {t('accounts.otherTitle')}
              </summary>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('accounts.otherHelp')}</p>
              <ul className={`mt-2 ${TABLE_BODY_CLASS}`}>{unfunded.map(rowFor)}</ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
