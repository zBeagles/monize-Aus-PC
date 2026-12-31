'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SuggestionsPanel } from '@/components/suggestions/SuggestionsPanel';
import { useFrequencyLabel } from '@/components/scheduled-transactions/useFrequencyLabel';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useAuthStore } from '@/store/authStore';
import { useSuggestions } from '@/hooks/useSuggestions';
import { suggestionsApi } from '@/lib/suggestions';
import { billTemplate } from '@/lib/suggestion-prefill';
import { createLogger } from '@/lib/logger';
import type { BillSuggestion } from '@/types/suggestion';

const ScheduledTransactionForm = dynamic(
  () =>
    import('@/components/scheduled-transactions/ScheduledTransactionForm').then(
      (m) => m.ScheduledTransactionForm,
    ),
  { ssr: false },
);

const logger = createLogger('BillSuggestions');

/** Suggested and dismissed Bills & Deposits; a suggestion opens the form filled in. */
export function BillSuggestions({ onCreated }: { onCreated: () => void }) {
  // Suggestions are the owner's: a delegate's request would only be refused.
  const isActing = useAuthStore((s) => !!s.actingAsUserId);
  return isActing ? null : <OwnerBillSuggestions onCreated={onCreated} />;
}

function OwnerBillSuggestions({ onCreated }: { onCreated: () => void }) {
  const t = useTranslations('suggestions');
  const frequencyLabel = useFrequencyLabel();
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  const state = useSuggestions<BillSuggestion>('bill', suggestionsApi.getBills);
  const [chosen, setChosen] = useState<{ suggestion: BillSuggestion; dismissalId?: string } | null>(null);

  const describe = (s: BillSuggestion) => ({
    heading: s.payeeName,
    detail: [
      `${formatCurrency(s.amount, s.currencyCode)}${s.amountVaries ? ` (${t('varies')})` : ''}`,
      frequencyLabel({ frequency: s.frequency }),
      t('bills.next', { date: formatDate(s.nextDueDate) }),
      s.accountName,
      s.categoryName,
      t('occurrences', { count: s.occurrences }),
    ]
      .filter(Boolean)
      .join(' · '),
  });

  const handleCreated = async () => {
    const dismissalId = chosen?.dismissalId;
    setChosen(null);
    if (dismissalId) {
      // The bill now covers it; forgetting the dismissal is tidying only.
      await suggestionsApi.restore(dismissalId).catch((error) => logger.error(error));
    }
    await state.reload();
    onCreated();
  };

  return (
    <>
      <SuggestionsPanel
        title={t('bills.title')}
        subtitle={t('bills.subtitle')}
        list={state.list}
        failed={state.failed}
        onRetry={state.reload}
        describe={describe}
        busyKey={state.busyKey}
        onDismiss={state.dismiss}
        onRestore={state.restore}
        act={(suggestion, dismissalId) => (
          <Button
            size="sm"
            onClick={() => setChosen({ suggestion, dismissalId })}
            aria-label={t('bills.createAria', { name: suggestion.payeeName })}
          >
            {t('bills.create')}
          </Button>
        )}
      />
      <Modal
        isOpen={chosen !== null}
        onClose={() => setChosen(null)}
        maxWidth="6xl"
        className="p-6 !max-w-[69rem]"
        title={t('bills.formTitle')}
        pushHistory
      >
        {chosen && (
          <ScheduledTransactionForm
            templateTransaction={billTemplate(chosen.suggestion)}
            initialFrequency={chosen.suggestion.frequency}
            initialNextDueDate={chosen.suggestion.nextDueDate}
            onSuccess={handleCreated}
            onCancel={() => setChosen(null)}
          />
        )}
      </Modal>
    </>
  );
}
