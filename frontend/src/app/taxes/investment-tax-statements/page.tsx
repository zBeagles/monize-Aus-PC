'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { ChevronLeftIcon, DocumentTextIcon } from '@heroicons/react/24/outline';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageLayout } from '@/components/layout/PageLayout';
import { InvestmentTaxStatementList } from '@/components/taxes/InvestmentTaxStatementList';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { UnsavedChangesDialog } from '@/components/ui/UnsavedChangesDialog';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { useFormModal } from '@/hooks/useFormModal';
import { accountsApi } from '@/lib/accounts';
import { getErrorMessage } from '@/lib/errors';
import { financialYearOf, normalizeFinancialYearStartMonth } from '@/lib/financial-year';
import { investmentTaxStatementsApi } from '@/lib/investment-tax-statements';
import { investmentsApi } from '@/lib/investments';
import { createLogger } from '@/lib/logger';
import { usePageAddAction } from '@/store/pageAddActionStore';
import { usePreferencesStore } from '@/store/preferencesStore';
import type { Account } from '@/types/account';
import type { Security } from '@/types/investment';
import type {
  CreateInvestmentTaxStatementData,
  HoldingPair,
  InvestmentTaxStatement,
} from '@/types/investment-tax-statement';

const InvestmentTaxStatementForm = dynamic(
  () => import('@/components/taxes/InvestmentTaxStatementForm').then((m) => m.InvestmentTaxStatementForm),
  { ssr: false },
);

const logger = createLogger('InvestmentTaxStatements');

/** The oldest financial year the pickers offer. */
const FIRST_YEAR = 2000;

export default function InvestmentTaxStatementsPage() {
  return (
    <ProtectedRoute>
      <InvestmentTaxStatementsContent />
    </ProtectedRoute>
  );
}

/**
 * End-of-financial-year tax statements, one per security per investment
 * account (HIN) per year (docs/specs/investment-tax-statements.md). The Tax
 * Summary uses a holding's statement in place of the distributions recorded
 * for it that year.
 */
function InvestmentTaxStatementsContent() {
  const t = useTranslations('taxes.statements');
  const tc = useTranslations('common');
  const today = useFinancialToday();
  const startMonth = normalizeFinancialYearStartMonth(
    usePreferencesStore((s) => s.preferences?.financialYearStartMonth),
  );
  // The statements arrive after the year ends, so last year is the default.
  const currentYear = financialYearOf(today, startMonth);
  const [year, setYear] = useState(currentYear - 1);
  const [statements, setStatements] = useState<InvestmentTaxStatement[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [securities, setSecurities] = useState<Security[]>([]);
  const [holdingPairs, setHoldingPairs] = useState<HoldingPair[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedYear, setLoadedYear] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<InvestmentTaxStatement | null>(null);
  const { showForm, editingItem, openCreate, openEdit, close, isEditing, modalProps, setFormDirty, unsavedChangesDialog } =
    useFormModal<InvestmentTaxStatement>();

  const fetchYear = useCallback(
    (financialYear: number) => {
      const run = async () => {
        try {
          const [rows, accountRows, securityRows] = await Promise.all([
            investmentTaxStatementsApi.list(financialYear),
            accountsApi.getAll(true),
            investmentsApi.getSecurities(true),
          ]);
          setStatements(rows);
          setAccounts(accountRows);
          setSecurities(securityRows);
          setLoadedYear(financialYear);
        } catch (error) {
          toast.error(getErrorMessage(error, t('toasts.loadFailed')));
          logger.error(error);
        } finally {
          setIsLoading(false);
        }
      };
      return run();
    },
    [t],
  );

  useEffect(() => {
    fetchYear(year);
  }, [fetchYear, year]);

  // Apart from the list: without it the form's pickers just offer everything.
  useEffect(() => {
    investmentTaxStatementsApi
      .holdingPairs(currentYear)
      .then(setHoldingPairs)
      .catch((error) => logger.error(error));
  }, [currentYear]);

  const handleYearChange = (next: number) => {
    setIsLoading(true);
    setYear(next);
  };

  const handleSubmit = async (data: CreateInvestmentTaxStatementData) => {
    try {
      if (editingItem) {
        const { accountId: _a, securityId: _s, financialYear: _y, ...amounts } = data;
        await investmentTaxStatementsApi.update(editingItem.id, amounts);
        toast.success(t('toasts.updated'));
      } else {
        await investmentTaxStatementsApi.create(data);
        toast.success(t('toasts.created'));
      }
      close();
      setIsLoading(true);
      // Show the year the statement went to; changing it fetches.
      if (!editingItem && data.financialYear !== year) setYear(data.financialYear);
      else await fetchYear(year);
    } catch (error) {
      toast.error(getErrorMessage(error, editingItem ? t('toasts.updateFailed') : t('toasts.createFailed')));
      throw error;
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    try {
      await investmentTaxStatementsApi.remove(deleting.id);
      toast.success(t('toasts.deleted'));
      setStatements((prev) => prev.filter((s) => s.id !== deleting.id));
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.deleteFailed')));
      logger.error(error);
    } finally {
      setDeleting(null);
    }
  };

  usePageAddAction(t('newButton'), openCreate);

  const yearNumbers = Array.from({ length: currentYear - FIRST_YEAR + 1 }, (_, i) => currentYear - i);
  const yearOptions = yearNumbers.map((y) => ({
    value: String(y),
    label: t('yearOption', { year: y }),
  }));
  // Rows shown belong to the year they were loaded for, never the one just picked.
  const shown = loadedYear === year ? statements : [];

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
        <PageHeader
          title={t('title')}
          subtitle={t('subtitle')}
          help='investmentTaxStatements'
          actions={<Button onClick={openCreate}>{t('newButton')}</Button>}
        />

        <div className={`${CARD_CLASS} mb-4 p-4`}>
          <div className="w-full sm:w-60">
            <Select
              label={t('financialYear')}
              options={yearOptions}
              value={String(year)}
              onChange={(e) => handleYearChange(Number(e.target.value))}
            />
          </div>
        </div>

        <Modal
          isOpen={showForm}
          onClose={close}
          {...modalProps}
          maxWidth="3xl"
          padding="md"
          title={isEditing ? t('modal.editTitle') : t('modal.newTitle')}
        >
          <InvestmentTaxStatementForm
            statement={editingItem ?? null}
            financialYear={editingItem?.financialYear ?? year}
            years={yearNumbers}
            holdingPairs={holdingPairs}
            accounts={accounts}
            securities={securities}
            onSubmit={handleSubmit}
            onCancel={close}
            onDirtyChange={setFormDirty}
          />
        </Modal>
        <UnsavedChangesDialog {...unsavedChangesDialog} />

        <ConfirmDialog
          isOpen={deleting !== null}
          title={t('delete.title')}
          message={t('delete.message', {
            symbol: deleting?.securitySymbol ?? '',
            account: deleting?.accountName ?? '',
            year: deleting?.financialYear ?? year,
          })}
          confirmLabel={tc('delete')}
          variant="danger"
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleting(null)}
        />

        <div className={`${CARD_CLASS} overflow-hidden`}>
          {isLoading ? (
            <LoadingSpinner text={t('loading')} />
          ) : shown.length === 0 ? (
            <EmptyState
              icon={<DocumentTextIcon />}
              title={t('emptyState.title', { year })}
              description={t('emptyState.body')}
              action={<Button onClick={openCreate}>{t('newButton')}</Button>}
            />
          ) : (
            <InvestmentTaxStatementList statements={shown} onEdit={openEdit} onDelete={setDeleting} />
          )}
        </div>
      </main>
    </PageLayout>
  );
}
