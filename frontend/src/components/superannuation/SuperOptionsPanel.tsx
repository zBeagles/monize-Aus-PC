'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { SuperOptionSplitForm, SuperOptionSwitchForm } from '@/components/superannuation/SuperOptionForms';
import { SuperannuationStatementForm } from '@/components/superannuation/SuperannuationStatementForm';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { getErrorMessage } from '@/lib/errors';
import { investmentsApi } from '@/lib/investments';
import { superannuationApi } from '@/lib/superannuation';
import type { Account } from '@/types/account';
import type { Security } from '@/types/investment';
import type { SuperannuationFund, SuperOptions } from '@/types/superannuation';

interface SuperOptionsPanelProps {
  account: Account;
  fund: SuperannuationFund;
  onChanged: () => void;
}

/**
 * A fund's investment options (docs/specs/super-fund-options.md): each
 * option's statement, the split of new money and switches. A balance-tracked
 * fund without options keeps the one statement form.
 */
export function SuperOptionsPanel({ account, fund, onChanged }: SuperOptionsPanelProps) {
  const t = useTranslations('taxes.superannuation');
  const { formatCurrency } = useNumberFormat();
  const [data, setData] = useState<SuperOptions | null>(null);
  const [securities, setSecurities] = useState<Security[]>([]);
  const [securityId, setSecurityId] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState(false);
  const byBalance = fund.trackingMethod === 'balance';

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [options, list] = await Promise.all([
          superannuationApi.getOptions(account.id),
          investmentsApi.getSecurities(),
        ]);
        if (!active) return;
        setData(options);
        setSecurities(list.filter((s) => s.securityType === 'SUPER_FUND'));
      } catch (error) {
        if (!active) return;
        setFailed(true);
        toast.error(getErrorMessage(error, t('options.failed')));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [account.id, version, t]);

  const changed = useCallback(() => {
    setVersion((v) => v + 1);
    onChanged();
  }, [onChanged]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      toast.success(t('options.saved'));
      changed();
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, t('options.failed')));
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Without its options a fund still takes a statement for the whole account.
  if (!data) {
    return failed && byBalance ? <SuperannuationStatementForm account={account} onRecorded={changed} /> : null;
  }
  const options = data.options;
  const shared = options.filter((o) => o.kind === 'shared');
  const used = new Set(options.map((o) => o.securityId));
  const money = (value: number) => formatCurrency(value, account.currencyCode);

  return (
    <div className="space-y-3">
      {byBalance && shared.length === 0 && <SuperannuationStatementForm account={account} onRecorded={changed} />}
      <details className="rounded-md border border-gray-200 p-3 dark:border-gray-700" open={options.length > 0}>
        <summary className="cursor-pointer text-sm font-medium text-gray-900 dark:text-gray-100">
          {t('options.title')}
        </summary>
        <div className="mt-2 space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t(byBalance ? 'options.helpBalance' : 'options.helpUnits')}
          </p>
          {data.inconsistent && (
            <p className="text-sm text-amber-700 dark:text-amber-300">
              {t('options.inconsistent', { date: data.inconsistent.date })}
            </p>
          )}
          {options.map((option) => (
            <div key={option.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-3 text-sm text-gray-900 dark:text-gray-100">
                <span className="font-semibold">{option.name}</span>
                {option.balance !== null && <span>{t('options.balance', { amount: money(option.balance) })}</span>}
                {option.cost !== null && <span>{t('options.cost', { amount: money(option.cost) })}</span>}
                {option.kind === 'value' && <span>{t('options.stated')}</span>}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={t('options.remove', { name: option.name })}
                  onClick={() => run(() => superannuationApi.removeOption(account.id, option.id))}
                >
                  {t('options.removeShort')}
                </Button>
              </div>
              <SuperannuationStatementForm account={account} option={option} onRecorded={changed} />
            </div>
          ))}
          {!!data.beforeSwitching && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {t('options.beforeSwitching', {
                amount: money(data.beforeSwitching),
              })}
            </p>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-full sm:w-72">
              <Select
                id={`super-option-add-${account.id}`}
                label={t('options.security')}
                value={securityId}
                onChange={(e) => setSecurityId(e.target.value)}
                options={[
                  { value: '', label: t('options.chooseSecurity') },
                  ...securities.filter((s) => !used.has(s.id)).map((s) => ({ value: s.id, label: s.name })),
                ]}
              />
            </div>
            <Button
              variant="outline"
              disabled={busy || !securityId}
              onClick={async () => {
                if (await run(() => superannuationApi.addOption(account.id, securityId))) setSecurityId('');
              }}
            >
              {t('options.add')}
            </Button>
          </div>
          {shared.length > 1 && (
            <>
              <SuperOptionSplitForm account={account} options={shared} splits={data.splits} busy={busy} run={run} />
              <SuperOptionSwitchForm
                account={account}
                options={shared}
                switches={data.switches}
                busy={busy}
                run={run}
              />
            </>
          )}
        </div>
      </details>
    </div>
  );
}
