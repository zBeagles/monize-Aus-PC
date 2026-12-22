'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslations } from 'next-intl';
import { AllocationEditor, type AllocationRow } from '@/components/securities/AllocationEditor';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { TABLE_BODY_CLASS } from '@/components/ui/Table';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { showErrorToast } from '@/lib/errors';
import { investmentsApi } from '@/lib/investments';
import type { AllocationBalance } from '@/types/investment';

interface BalanceMixCardProps {
  balances: AllocationBalance[];
  classOptions: { value: string; label: string }[];
  nameOf: (assetClass: string) => string;
  onSaved: () => void;
}

/**
 * What each account's cash balance is invested in: how a super option or other
 * balance-only investment counts towards the mix.
 */
export function BalanceMixCard({ balances, classOptions, nameOf, onSaved }: BalanceMixCardProps) {
  const t = useTranslations('investments');
  const { formatCurrency, formatPercent } = useNumberFormat();
  const [editing, setEditing] = useState<string | null>(null);
  const [rows, setRows] = useState<AllocationRow[]>([]);
  const [saving, setSaving] = useState(false);

  if (balances.length === 0) return null;

  const filled = rows.filter((r) => r.name.trim() !== '' && r.weight !== '');
  const over = filled.reduce((sum, r) => sum + Math.round(Number(r.weight) * 100), 0) > 10000;

  const edit = (balance: AllocationBalance) => {
    setEditing(balance.accountId);
    setRows(
      balance.slices.length > 0
        ? balance.slices.map((s) => ({ name: s.assetClass, weight: String(s.targetPercent) }))
        : [{ name: '', weight: '' }],
    );
  };

  const save = async (accountId: string) => {
    setSaving(true);
    try {
      await investmentsApi.setBalanceMix(
        accountId,
        filled.map((r) => ({ assetClass: r.name.trim(), targetPercent: Number(r.weight) })),
      );
      toast.success(t('targetAllocation.balanceSaved'));
      setEditing(null);
      onSaved();
    } catch (error) {
      showErrorToast(error, t('targetAllocation.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`${CARD_CLASS} p-4 sm:p-6 space-y-3`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
        {t('targetAllocation.balancesTitle')}
      </h2>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        {t('targetAllocation.balancesHelp')}
      </p>
      <ul className={TABLE_BODY_CLASS}>
        {balances.map((balance) => (
          <li key={balance.accountId} className="py-3 space-y-2">
            <div className="flex justify-between gap-3 text-sm font-medium text-gray-900 dark:text-gray-100">
              <span className="min-w-0 truncate">{balance.accountName}</span>
              <span className="whitespace-nowrap">
                {formatCurrency(balance.cashBalance, balance.currencyCode)}
              </span>
            </div>
            {editing === balance.accountId ? (
              <>
                <AllocationEditor
                  value={rows}
                  onChange={setRows}
                  options={classOptions}
                  namePlaceholder={t('targetAllocation.classPlaceholder')}
                  nameAriaLabel={t('targetAllocation.classAriaLabel')}
                  addRowLabel={t('targetAllocation.addClass')}
                  hideRemainder
                />
                {over && (
                  <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                    {t('targetAllocation.balanceOver')}
                  </p>
                )}
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => void save(balance.accountId)}
                    disabled={over}
                    isLoading={saving}
                  >
                    {t('targetAllocation.balanceSave')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
                    {t('targetAllocation.balanceCancel')}
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-3 text-sm text-gray-600 dark:text-gray-400">
                <span>
                  {balance.slices.length === 0
                    ? t('targetAllocation.balanceAllCash')
                    : balance.slices
                        .map((s) => `${nameOf(s.assetClass)} ${formatPercent(s.targetPercent, 1)}`)
                        .join(', ')}
                </span>
                <Button size="sm" variant="secondary" onClick={() => edit(balance)}>
                  {t('targetAllocation.balanceEdit')}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
