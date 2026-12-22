'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useTranslations } from 'next-intl';
import { BalanceMixCard } from '@/components/investments/BalanceMixCard';
import { PageLayout } from '@/components/layout/PageLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { AllocationEditor, type AllocationRow } from '@/components/securities/AllocationEditor';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { TABLE_BODY_CLASS } from '@/components/ui/Table';
import { MultiSelect } from '@/components/ui/MultiSelect';
import { useAccountPickerIcon } from '@/components/accounts/shared/AccountPickerIcon';
import { useAssetClassLabel } from '@/hooks/useAssetClassLabel';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { useAccountOptionLabel } from '@/hooks/useMainAccountName';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useAuthStore } from '@/store/authStore';
import { ASSET_CLASS_KEYS, isAssetClassKey } from '@/lib/asset-classes';
import { showErrorToast } from '@/lib/errors';
import { investmentsApi } from '@/lib/investments';
import { createLogger } from '@/lib/logger';
import type { Account } from '@/types/account';
import type { TargetAllocation, TargetAllocationRow } from '@/types/investment';

const logger = createLogger('TargetAllocation');
const OTHER = 'other';
const LINK_CLASS = 'font-medium text-blue-600 dark:text-blue-400 hover:underline';
const CELL = 'px-3 py-2 text-right whitespace-nowrap';
const NOTICE =
  'rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-amber-800 dark:text-amber-200';

/** The editor's rows: the saved mix, or what is held now with nothing filled in. */
function editorRows(data: TargetAllocation): AllocationRow[] {
  if (data.targets.length > 0) {
    return data.targets.map((t) => ({
      name: t.assetClass,
      weight: String(t.targetPercent),
    }));
  }
  return data.rows.map((r) => ({ name: r.assetClass, weight: '' }));
}

export function TargetAllocationView() {
  const t = useTranslations('investments');
  const classLabel = useAssetClassLabel();
  const { formatCurrency, formatPercent } = useNumberFormat();
  const getAccountDisplayName = useAccountOptionLabel();
  const accountIcon = useAccountPickerIcon();
  // A delegate may look at the comparison; only the owner sets the targets.
  const readOnly = useAuthStore((s) => s.actingAsUserId) !== null;

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selected, setSelected] = useLocalStorage<string[]>('monize-target-allocation-accounts', []);
  const [loaded, setLoaded] = useState<{ key: string; value: TargetAllocation } | null>(null);
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState<AllocationRow[]>([]);
  const [saving, setSaving] = useState(false);
  // Bumped to ask again after a save or a failure.
  const [reloads, setReloads] = useState(0);
  // Only the newest request may answer, and the editor is filled once so a
  // change of accounts keeps what is being typed.
  const request = useRef(0);
  const editorFilled = useRef(false);
  const selectedKey = [...selected].sort().join(',');
  // Figures for another selection are never shown under this one.
  const data = loaded?.key === selectedKey ? loaded.value : null;

  useEffect(() => {
    const current = ++request.current;
    investmentsApi
      .getTargetAllocation(selectedKey ? selectedKey.split(',') : undefined)
      .then((next) => {
        if (current !== request.current) return;
        setLoaded({ key: selectedKey, value: next });
        setFailed(false);
        if (!editorFilled.current) {
          editorFilled.current = true;
          setRows(editorRows(next));
        }
      })
      .catch((error) => {
        if (current !== request.current) return;
        logger.error('Failed to load target allocation:', error);
        setLoaded(null);
        setFailed(true);
      });
  }, [selectedKey, reloads]);

  useEffect(() => {
    investmentsApi
      .getInvestmentAccounts()
      .then((list) => {
        setAccounts(list);
        // A saved choice of an account that is gone would show nothing held.
        const selectable = new Set(
          list
            .filter((a) => a.accountSubType === 'INVESTMENT_BROKERAGE' || !a.accountSubType)
            .map((a) => a.id),
        );
        setSelected((ids) =>
          ids.every((id) => selectable.has(id)) ? ids : ids.filter((id) => selectable.has(id)),
        );
      })
      .catch((error) => logger.error('Failed to load accounts:', error));
  }, [setSelected]);

  const accountOptions = useMemo(
    () =>
      accounts
        .filter((a) => a.accountSubType === 'INVESTMENT_BROKERAGE' || !a.accountSubType)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((a) => ({
          value: a.id,
          label: getAccountDisplayName(a),
          icon: accountIcon(a),
        })),
    [accounts, getAccountDisplayName, accountIcon],
  );

  const nameOf = useCallback(
    (name: string) =>
      name === OTHER
        ? t('targetAllocation.other')
        : classLabel({
            assetClass: name,
            assetClassKey: isAssetClassKey(name) ? name : null,
          }),
    [classLabel, t],
  );

  const classOptions = useMemo(() => {
    const names = new Set<string>([
      ...ASSET_CLASS_KEYS,
      OTHER,
      ...(data?.rows.map((r) => r.assetClass) ?? []),
      ...(data?.targets.map((target) => target.assetClass) ?? []),
    ]);
    return [...names].map((value) => ({ value, label: nameOf(value) }));
  }, [data, nameOf]);

  const filled = rows.filter((r) => r.name.trim() !== '' && r.weight !== '');
  // Hundredths, as the server adds them.
  const total = filled.reduce((sum, r) => sum + Math.round(Number(r.weight) * 100), 0);
  const canSave = filled.length === 0 || total === 10000;

  const save = async () => {
    setSaving(true);
    try {
      await investmentsApi.setTargetAllocation(
        filled.map((r) => ({ assetClass: r.name.trim(), targetPercent: Number(r.weight) })),
      );
      toast.success(t('targetAllocation.saved'));
      setReloads((n) => n + 1);
    } catch (error) {
      showErrorToast(error, t('targetAllocation.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const money = (value: number) => formatCurrency(value, data?.currencyCode);
  const percent = (value: number | null) => (value === null ? '—' : formatPercent(value, 1));
  const trade = (row: TargetAllocationRow) => {
    if (row.tradeValue === null) return '—';
    if (row.tradeValue === 0) return t('targetAllocation.onTarget');
    return row.tradeValue > 0
      ? t('targetAllocation.buy', { amount: money(row.tradeValue) })
      : t('targetAllocation.sell', { amount: money(-row.tradeValue) });
  };

  return (
    <PageLayout>
      <main className="px-4 sm:px-6 lg:px-12 pt-6 pb-8">
        <PageHeader
          title={t('targetAllocation.title')}
          subtitle={t('targetAllocation.subtitle')}
          help="investments"
          actions={
            <div className="w-full sm:w-64">
              <MultiSelect
                value={selected}
                onChange={setSelected}
                placeholder={t('page.allInvestmentAccounts')}
                showSearch={false}
                options={accountOptions}
              />
            </div>
          }
        />
        <p className="mb-4">
          <Link href="/investments" className={LINK_CLASS}>
            {t('targetAllocation.back')}
          </Link>
        </p>

        {failed && (
          <div role="alert" className={`${NOTICE} flex items-center gap-3`}>
            <span>{t('targetAllocation.loadFailed')}</span>
            <Button variant="secondary" size="sm" onClick={() => setReloads((n) => n + 1)}>
              {t('targetAllocation.retry')}
            </Button>
          </div>
        )}
        {!data && !failed && <LoadingSpinner />}

        {data && (
          <div className="grid grid-cols-1 xl:grid-cols-[2fr_1fr] gap-6">
            <section className={`${CARD_CLASS} p-4 sm:p-6 space-y-4`}>
              <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                {t('targetAllocation.comparisonTitle')}
              </h2>
              {data.unpricedSymbols.length > 0 && (
                <p className={NOTICE}>
                  {t('targetAllocation.unpriced', { symbols: data.unpricedSymbols.join(', ') })}{' '}
                  <Link href="/securities" className={LINK_CLASS}>
                    {t('targetAllocation.securitiesLink')}
                  </Link>
                </p>
              )}
              {data.missingRatePairs.length > 0 && (
                <p className={NOTICE}>
                  {t('targetAllocation.missingRates', { pairs: data.missingRatePairs.join(', ') })}{' '}
                  <Link href="/currencies" className={LINK_CLASS}>
                    {t('targetAllocation.currenciesLink')}
                  </Link>
                </p>
              )}
              {data.unclassifiedSymbols.length > 0 && (
                <p className={NOTICE}>
                  {t('targetAllocation.unclassified', {
                    symbols: data.unclassifiedSymbols.join(', '),
                  })}{' '}
                  <Link href="/securities" className={LINK_CLASS}>
                    {t('targetAllocation.securitiesLink')}
                  </Link>
                </p>
              )}
              {data.targets.length === 0 && (
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {t('targetAllocation.noTargets')}
                </p>
              )}
              {data.targets.length > 0 && data.valuationComplete && data.knownSubtotal <= 0 && (
                <p className={NOTICE}>{t('targetAllocation.nothingToShare')}</p>
              )}
              {data.rows.length === 0 ? (
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {t('targetAllocation.empty')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm text-gray-900 dark:text-gray-100">
                    <thead className="text-gray-500 dark:text-gray-400">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">
                          {t('targetAllocation.columns.class')}
                        </th>
                        {(['current', 'currentPercent', 'targetPercent', 'targetValue', 'trade'] as const).map(
                          (column) => (
                            <th key={column} className={`${CELL} font-medium`}>
                              {t(`targetAllocation.columns.${column}`)}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody className={TABLE_BODY_CLASS}>
                      {data.rows.map((row) => (
                        <tr key={row.assetClass}>
                          <th scope="row" className="px-3 py-2 text-left font-normal">
                            {nameOf(row.assetClass)}
                          </th>
                          <td className={CELL}>{money(row.currentValue)}</td>
                          <td className={CELL}>{percent(row.currentPercent)}</td>
                          <td className={CELL}>{percent(row.targetPercent)}</td>
                          <td className={CELL}>
                            {row.targetValue === null ? '—' : money(row.targetValue)}
                          </td>
                          <td className={`${CELL} font-medium`}>{trade(row)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="font-semibold">
                      <tr>
                        <th scope="row" className="px-3 py-2 text-left">
                          {data.valuationComplete
                            ? t('targetAllocation.total')
                            : t('targetAllocation.knownTotal')}
                        </th>
                        <td className={CELL}>{money(data.knownSubtotal)}</td>
                        <td colSpan={4} />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t('targetAllocation.tradeNote')}
              </p>
            </section>

            {!readOnly && (
              <div className="space-y-6 self-start">
              <section className={`${CARD_CLASS} p-4 sm:p-6 space-y-3`}>
                <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                  {t('targetAllocation.targetsTitle')}
                </h2>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {t('targetAllocation.targetsHelp')}
                </p>
                <AllocationEditor
                  value={rows}
                  onChange={setRows}
                  options={classOptions}
                  namePlaceholder={t('targetAllocation.classPlaceholder')}
                  nameAriaLabel={t('targetAllocation.classAriaLabel')}
                  addRowLabel={t('targetAllocation.addClass')}
                  hideRemainder
                />
                {!canSave && (
                  <p className="text-sm text-amber-700 dark:text-amber-300">
                    {t('targetAllocation.mustTotal')}
                  </p>
                )}
                <Button onClick={() => void save()} disabled={!canSave} isLoading={saving}>
                  {t('targetAllocation.save')}
                </Button>
              </section>
              <BalanceMixCard
                balances={data.balances}
                classOptions={classOptions}
                nameOf={nameOf}
                onSaved={() => setReloads((n) => n + 1)}
              />
              </div>
            )}
          </div>
        )}
      </main>
    </PageLayout>
  );
}
