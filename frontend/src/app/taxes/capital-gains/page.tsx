'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageLayout } from '@/components/layout/PageLayout';
import { ReportError } from '@/components/reports/ReportError';
import { ReportToolbarActions } from '@/components/reports/ReportToolbarActions';
import { CapitalGainsCpiForm } from '@/components/taxes/CapitalGainsCpiForm';
import { CapitalGainsDisposals } from '@/components/taxes/CapitalGainsDisposals';
import { CapitalGainsOpeningLossForm } from '@/components/taxes/CapitalGainsOpeningLossForm';
import { CapitalGainsSummaryCard } from '@/components/taxes/CapitalGainsSummaryCard';
import { CARD_CLASS } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useHouseholdMembers } from '@/hooks/useHouseholdMembers';
import { useReportData } from '@/hooks/useReportData';
import { capitalGainsApi } from '@/lib/capital-gains';
import { exportToCsv } from '@/lib/csv-export';
import { getErrorMessage } from '@/lib/errors';
import { financialYearOf, normalizeFinancialYearStartMonth } from '@/lib/financial-year';
import { createLogger } from '@/lib/logger';
import { usePreferencesStore } from '@/store/preferencesStore';
import type { CapitalGains } from '@/types/capital-gains';

const logger = createLogger('CapitalGains');

/** Years offered, back from the current one: returns can be amended for two to four. */
const YEARS_OFFERED = 10;

export default function CapitalGainsPage() {
  return (
    <ProtectedRoute>
      <CapitalGainsContent />
    </ProtectedRoute>
  );
}

function CapitalGainsContent() {
  const t = useTranslations('taxes.capitalGains');
  const today = useFinancialToday();
  const startMonth = normalizeFinancialYearStartMonth(
    usePreferencesStore((s) => s.preferences?.financialYearStartMonth),
  );
  const currentYear = financialYearOf(today, startMonth);
  const [year, setYear] = useState(currentYear);
  const {
    members,
    loaded: membersLoaded,
    error: membersError,
    reload: reloadMembers,
  } = useHouseholdMembers();
  const [pickedMember, setPickedMember] = useState('');
  // Tax is per person: with a household, the first person until another is picked.
  const memberId = members.find((m) => m.id === pickedMember)?.id ?? members[0]?.id ?? null;
  const [isSaving, setIsSaving] = useState(false);
  const { data, isLoading, error, reload } = useReportData<CapitalGains>(
    () => capitalGainsApi.get(year, memberId),
    [year, memberId],
  );
  const result =
    data && data.financialYear === year && data.householdMemberId === memberId ? data : null;

  const change = async (write: () => Promise<void>) => {
    setIsSaving(true);
    try {
      await write();
      toast.success(t('toasts.saved'));
      reload();
    } catch (saveError) {
      toast.error(getErrorMessage(saveError, t('toasts.saveFailed')));
      logger.error(saveError);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExport = (gains: CapitalGains) => {
    exportToCsv(
      `capital-gains-FY${gains.financialYear}`,
      [
        t('csv.sold'),
        t('csv.holding'),
        t('csv.account'),
        t('csv.bought'),
        t('csv.units'),
        t('csv.proceeds'),
        t('csv.cost'),
        t('csv.gain'),
        t('csv.discount'),
        t('csv.period'),
      ],
      gains.disposals.flatMap((d) =>
        d.parcels.map((p) => [
          d.date,
          d.symbol ?? d.securityName,
          d.accountName,
          p.acquiredOn,
          p.quantity,
          p.proceeds,
          p.cost,
          p.gain,
          p.discountable ? t('table.discountYes') : t('table.discountNo'),
          p.period ? t(`table.${p.period}`) : '',
        ]),
      ),
    );
  };

  return (
    <PageLayout>
      <main className="px-4 sm:px-6 lg:px-12 pt-6 pb-8">
        <Link
          href="/taxes"
          className="mb-2 -ml-1 inline-flex items-center gap-1 rounded text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
        >
          <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
          {t('backToTaxes')}
        </Link>
        <PageHeader title={t('title')} subtitle={t('subtitle')} help="capitalGains" />

        <div className={`${CARD_CLASS} mb-4 p-4 flex flex-wrap items-end gap-4`}>
          <div className="w-full sm:w-60">
            <Select
              label={t('financialYear')}
              options={Array.from({ length: YEARS_OFFERED }, (_, i) => currentYear - i).map((y) => ({
                value: String(y),
                label: t('yearOption', { year: y }),
              }))}
              value={String(year)}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </div>
          {members.length > 0 && (
            <div className="w-full sm:w-60">
              <Select
                label={t('person')}
                options={members.map((m) => ({ value: m.id, label: m.name }))}
                value={memberId ?? ''}
                onChange={(e) => setPickedMember(e.target.value)}
              />
            </div>
          )}
          <ReportToolbarActions
            disabled={!result || result.disposals.length === 0}
            onExportCsv={() => result && handleExport(result)}
          />
        </div>

        {error || membersError ? (
          <ReportError onRetry={membersError ? reloadMembers : reload} />
        ) : !membersLoaded || !result || (isLoading && !isSaving && !data) ? (
          <LoadingSpinner text={t('loading')} />
        ) : !result.summary ? (
          <div className={`${CARD_CLASS} p-6`} role="status">
            <p className="font-medium text-gray-900 dark:text-gray-100">{t('unavailable.title')}</p>
            {result.unavailable && (
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                {t(`unavailable.${result.unavailable}`, { year: result.financialYear })}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <CapitalGainsSummaryCard result={result} summary={result.summary} />
              <CapitalGainsOpeningLossForm
                key={`${result.financialYear}:${memberId ?? 'self'}:${result.openingLoss?.amount ?? ''}`}
                result={result}
                isSaving={isSaving}
                onSave={(amount) =>
                  change(() => capitalGainsApi.setOpeningLoss(memberId, result.financialYear, amount))
                }
              />
            </div>
            {(result.cpi.length > 0 || result.missingQuarters.length > 0) && (
              <CapitalGainsCpiForm
                key={JSON.stringify([result.cpi, result.missingQuarters])}
                cpi={result.cpi}
                missingQuarters={result.missingQuarters}
                isSaving={isSaving}
                onSave={(quarter, value) => change(() => capitalGainsApi.setCpi(quarter, value))}
              />
            )}
            <div className={`${CARD_CLASS} overflow-hidden`}>
              <h2 className="px-6 py-3 border-b border-gray-200 dark:border-gray-700 text-lg font-semibold text-gray-900 dark:text-gray-100">
                {t('table.heading')}
              </h2>
              {result.disposals.length === 0 ? (
                <EmptyState
                  title={t('empty.title', { year: result.financialYear })}
                  description={t('empty.body')}
                />
              ) : (
                <CapitalGainsDisposals
                  disposals={result.disposals}
                  isSaving={isSaving || isLoading}
                  onMethodChange={(id, method) => change(() => capitalGainsApi.setSaleMethod(id, method))}
                />
              )}
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400">{t('notModelled')}</p>
          </div>
        )}
      </main>
    </PageLayout>
  );
}
