'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageLayout } from '@/components/layout/PageLayout';
import { TaxEstimateBrackets } from '@/components/taxes/TaxEstimateBrackets';
import { TaxEstimateForm } from '@/components/taxes/TaxEstimateForm';
import { TaxEstimateResult } from '@/components/taxes/TaxEstimateResult';
import { CARD_CLASS } from '@/components/ui/Card';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useHouseholdMembers } from '@/hooks/useHouseholdMembers';
import { useReportData } from '@/hooks/useReportData';
import { ReportError } from '@/components/reports/ReportError';
import { categoriesApi } from '@/lib/categories';
import { getErrorMessage } from '@/lib/errors';
import { financialYearOf, normalizeFinancialYearStartMonth } from '@/lib/financial-year';
import { createLogger } from '@/lib/logger';
import { taxEstimateApi } from '@/lib/tax-estimate';
import { usePreferencesStore } from '@/store/preferencesStore';
import type { Category } from '@/types/category';
import type { TaxEstimate, TaxEstimateInputs } from '@/types/tax-estimate';

const logger = createLogger('TaxEstimate');

export default function TaxEstimatePage() {
  return (
    <ProtectedRoute>
      <TaxEstimateContent />
    </ProtectedRoute>
  );
}

function TaxEstimateContent() {
  const t = useTranslations('taxes.estimate');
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
  const [categories, setCategories] = useState<Category[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  // A save's answer replaces the loaded one only for the year and person saved.
  const [savedResult, setSavedResult] = useState<TaxEstimate | null>(null);
  const { data, isLoading, error, reload } = useReportData<TaxEstimate>(
    () => taxEstimateApi.get(year, memberId),
    [year, memberId],
  );

  useEffect(() => {
    categoriesApi
      .getAll()
      .then(setCategories)
      .catch((loadError) => logger.error(loadError));
  }, []);

  const matches = (result: TaxEstimate | null) =>
    result !== null && result.financialYear === year && result.householdMemberId === memberId;
  const result = matches(savedResult) ? savedResult : matches(data) ? data : null;

  // Every year from the current one back to the first with records.
  const firstYear = Math.min(data?.firstYear ?? year, year);
  const years = Array.from({ length: currentYear - firstYear + 1 }, (_, i) => currentYear - i);

  const persist = async (request: () => Promise<TaxEstimate>) => {
    setIsSaving(true);
    try {
      setSavedResult(await request());
      toast.success(t('toasts.saved'));
    } catch (saveError) {
      toast.error(getErrorMessage(saveError, t('toasts.saveFailed')));
      logger.error(saveError);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = (inputs: TaxEstimateInputs) =>
    persist(() => taxEstimateApi.save(year, memberId, inputs));

  const change = (apply: () => void) => {
    setSavedResult(null);
    apply();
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
        <PageHeader title={t('title')} subtitle={t('subtitle')} help="taxEstimate" />

        <div className={`${CARD_CLASS} mb-4 p-4 flex flex-wrap gap-4`}>
          <div className="w-full sm:w-60">
            <Select
              label={t('financialYear')}
              options={years.map((y) => ({
                value: String(y),
                label: t('yearOption', { year: y }),
              }))}
              value={String(year)}
              onChange={(e) => change(() => setYear(Number(e.target.value)))}
            />
          </div>
          {members.length > 0 && (
            <div className="w-full sm:w-60">
              <Select
                label={t('person')}
                options={members.map((m) => ({ value: m.id, label: m.name }))}
                value={memberId ?? ''}
                onChange={(e) => change(() => setPickedMember(e.target.value))}
              />
            </div>
          )}
        </div>

        {error || membersError ? (
          <ReportError onRetry={membersError ? reloadMembers : reload} />
        ) : isLoading || !membersLoaded || !result ? (
          <LoadingSpinner text={t('loading')} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <TaxEstimateResult result={result} />
            <div className="space-y-6">
              {result.rates && (
                <div className={`${CARD_CLASS} p-6`}>
                  <TaxEstimateBrackets
                    key={`${result.financialYear}:${JSON.stringify(result.rates)}`}
                    year={result.financialYear}
                    rates={result.rates}
                    isSaving={isSaving}
                    onSave={(rates) => persist(() => taxEstimateApi.saveRates(year, memberId, rates))}
                    onReset={() => persist(() => taxEstimateApi.resetRates(year, memberId))}
                  />
                </div>
              )}
              <div className={`${CARD_CLASS} p-6`}>
              <TaxEstimateForm
                key={`${result.financialYear}:${result.householdMemberId ?? 'self'}`}
                inputs={result.inputs}
                categories={categories}
                isSaving={isSaving}
                onSubmit={handleSubmit}
              />
              </div>
            </div>
          </div>
        )}
      </main>
    </PageLayout>
  );
}
