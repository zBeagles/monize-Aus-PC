'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useFrequencyLabel } from '@/components/scheduled-transactions/useFrequencyLabel';
import { PlusCircleIcon } from '@heroicons/react/24/outline';
import { format, subMonths } from 'date-fns';
import { transactionsApi } from '@/lib/transactions';
import { suggestionsApi } from '@/lib/suggestions';
import { billTemplate } from '@/lib/suggestion-prefill';
import { scheduledTransactionsApi } from '@/lib/scheduled-transactions';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { useDateFormat } from '@/hooks/useDateFormat';
import { Modal } from '@/components/ui/Modal';
import { createLogger } from '@/lib/logger';
import type { BillSuggestion } from '@/types/suggestion';
import type { ScheduledTransaction } from '@/types/scheduled-transaction';
import {
  SCHEDULED_KIND_AMOUNT_CLASSES,
  occurrenceKind,
} from '@/lib/scheduled-kind';
import {
  nextOccurrenceDueDate,
  nextOccurrenceEffectiveAmount,
} from '@/lib/scheduled-effective-amount';
import { UnknownAmount } from '@/components/ui/UnknownAmount';
import { CARD_CLASS } from '@/components/ui/Card';

// The scheduled-transaction form is heavy and only needed once the user opens
// the "create bill" modal, so load it lazily.
const ScheduledTransactionForm = dynamic(
  () =>
    import('@/components/scheduled-transactions/ScheduledTransactionForm').then(
      (m) => m.ScheduledTransactionForm,
    ),
  { ssr: false },
);

const logger = createLogger('RecurringChargesPanel');

interface RecurringChargesPanelProps {
  accountId: string;
  /** Another user's account shared with this one. */
  isJoint?: boolean;
}

/**
 * Suggestions read the caller's own rows, so a joint account (whose rows are
 * the owner's) asks the account-scoped detection, which runs as the owner.
 */
async function jointSuggestions(accountId: string): Promise<BillSuggestion[]> {
  const now = new Date();
  const charges = await transactionsApi.getRecurringCharges({
    accountId,
    startDate: format(subMonths(now, 12), 'yyyy-MM-dd'),
    endDate: format(now, 'yyyy-MM-dd'),
  });
  return charges
    .filter((c) => c.frequency !== 'irregular')
    .map(
      (c) =>
        ({
          key: `${c.payeeId ?? c.payeeName}|${c.currencyCode}`,
          accountId,
          payeeId: c.payeeId,
          payeeName: c.payeeName,
          categoryId: c.categoryId,
          categoryName: c.categoryName,
          currencyCode: c.currencyCode,
          amount: -Math.abs(c.currentAmount),
          frequency: c.frequency.toUpperCase() as BillSuggestion['frequency'],
        }) as BillSuggestion,
    );
}

/**
 * Colour and sign a scheduled bill's amount by the kind of the OCCURRENCE whose
 * magnitude is printed beside them: transfers blue, income green, expense red.
 *
 * Both used to key off the stored sign, on the argument that "an exchange rate is
 * positive, so it cannot flip the direction". That is true of one scalar times one
 * rate and false of a mixed-sign split parent, where only the investment line
 * re-prices -- so a parent stored at -10 that now posts +20 rendered as
 * "-$20.00" in red: the sign, the colour and the number describing two different
 * events. `occurrenceKind` is the one place this decision is made, and it already
 * falls back to the schedule's sign when the occurrence cannot be priced (issue
 * #1247).
 */
function scheduledAmountClass(s: ScheduledTransaction): string {
  return SCHEDULED_KIND_AMOUNT_CLASSES[
    occurrenceKind(nextOccurrenceEffectiveAmount(s), s)
  ];
}

/** Signed prefix for a scheduled bill amount; transfers carry no +/-. */
function scheduledAmountSign(s: ScheduledTransaction): string {
  const kind = occurrenceKind(nextOccurrenceEffectiveAmount(s), s);
  // A transfer carries no direction by nature, a reminder states no amount, and
  // `unknown` means the server could not derive which way this occurrence goes --
  // printing either sign there would be a guess with a symbol in front of it.
  if (kind === 'transfer' || kind === 'reminder' || kind === 'unknown') return '';
  return kind === 'bill' ? '-' : '+';
}

/**
 * Recurring charges on an account. Lists the scheduled bills already defined
 * against the account, then the server's suggestions for it (the same answer
 * the Bills & Deposits page gives, so a dismissal holds here too). Shared by
 * the credit-card and banking detail views.
 */
export function RecurringChargesPanel({ accountId, isJoint }: RecurringChargesPanelProps) {
  const t = useTranslations('accountDetail');
  const frequencyLabel = useFrequencyLabel();
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();

  const [scheduled, setScheduled] = useState<ScheduledTransaction[]>([]);
  const [detected, setDetected] = useState<BillSuggestion[]>([]);
  const [loadedForId, setLoadedForId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [chosen, setChosen] = useState<BillSuggestion | null>(null);
  const isLoading = loadedForId !== accountId;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Independent error handling, so a failure in one never blanks the other.
      const [schedules, suggestions] = await Promise.all([
        scheduledTransactionsApi.getAll().catch((error) => {
          logger.error('Failed to load scheduled transactions:', error);
          return [] as ScheduledTransaction[];
        }),
        (isJoint
          ? jointSuggestions(accountId)
          : suggestionsApi.getBills().then((list) => list.suggestions)
        ).catch((error) => {
            logger.error('Failed to load bill suggestions:', error);
            return [] as BillSuggestion[];
          }),
      ]);

      if (cancelled) return;
      setScheduled(schedules);
      const covered = new Set(
        schedules.filter((s) => s.accountId === accountId && s.isActive).map((s) => s.payeeId),
      );
      setDetected(
        suggestions.filter(
          (c) => c.accountId === accountId && !(isJoint && c.payeeId && covered.has(c.payeeId)),
        ),
      );
      setLoadedForId(accountId);
    })();
    return () => {
      cancelled = true;
    };
    // reloadKey re-runs the load after a schedule is created so it moves from
    // the "possible" list into the "scheduled" list.
  }, [accountId, isJoint, reloadKey]);

  // Active bills booked against this account, most-imminent first.
  const scheduledForAccount = useMemo(
    () =>
      scheduled
        .filter((s) => s.accountId === accountId && s.isActive)
        // Ordered by the date each occurrence actually falls on: an override can
        // move the next one off its recurrence slot (issue #1247).
        .sort((a, b) =>
          nextOccurrenceDueDate(a).localeCompare(nextOccurrenceDueDate(b)),
        ),
    [scheduled, accountId],
  );

  const isEmpty = scheduledForAccount.length === 0 && detected.length === 0;

  return (
    <section>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1">
        {t('recurring.title')}
      </h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{t('recurring.subtitle')}</p>
      <div className={`${CARD_CLASS} p-4 space-y-6`}>
        {isLoading ? (
          <div className="h-20 rounded bg-gray-100 dark:bg-gray-700 animate-pulse skeleton-shimmer" />
        ) : isEmpty ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('recurring.empty')}</p>
        ) : (
          <>
            {scheduledForAccount.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
                  {t('recurring.scheduledTitle')}
                </h3>
                <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                  {scheduledForAccount.map((s) => (
                    <li key={s.id} className="flex items-center justify-between py-2">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                          {s.payeeName || s.name}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          {frequencyLabel(s)}
                          {' · '}
                          {/* The date the occurrence actually falls on, which is
                              what the list is already sorted by. `nextDueDate` is
                              the recurrence slot, so printing it announced a
                              payment on a day the user had moved -- beside the
                              re-priced amount, on the same line (issue #1247). */}
                          {t('recurring.nextDue', {
                            date: formatDate(nextOccurrenceDueDate(s)),
                          })}
                        </div>
                      </div>
                      <div
                        className={`text-sm font-medium tabular-nums ${scheduledAmountClass(s)}`}
                      >
                        {/* The amount the next occurrence would post today, from
                            the server's effective-amount contract -- not the
                            persisted `amount`, which for an FX-sensitive schedule
                            was calculated at an older rate (issue #1247). */}
                        {(() => {
                          const effective = nextOccurrenceEffectiveAmount(s);
                          if (effective.amount === null) return <UnknownAmount />;
                          return (
                            <>
                              {scheduledAmountSign(s)}
                              {formatCurrency(
                                Math.abs(effective.amount),
                                effective.currencyCode,
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {detected.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">
                  {t('recurring.detectedTitle')}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
                  {t('recurring.detectedSubtitle')}
                </p>
                <ul className="divide-y divide-gray-100 dark:divide-gray-700">
                  {detected.map((c) => (
                    <li
                      key={c.key}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                          {c.payeeName}
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          {frequencyLabel({ frequency: c.frequency })}
                          {c.categoryName ? ` · ${c.categoryName}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        <span className="text-sm font-medium text-gray-900 dark:text-gray-100 tabular-nums">
                          {c.amount < 0 ? '-' : '+'}
                          {formatCurrency(Math.abs(c.amount), c.currencyCode)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setChosen(c)}
                          aria-label={t('recurring.createBillAria', { payee: c.payeeName })}
                          title={t('recurring.createBill')}
                          className="inline-flex items-center gap-1 rounded-md border border-gray-300 dark:border-gray-600 px-2 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-gray-50 dark:hover:bg-gray-700/60 transition-colors"
                        >
                          <PlusCircleIcon className="h-4 w-4" />
                          <span className="hidden sm:inline">{t('recurring.createBill')}</span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      <Modal
        isOpen={chosen !== null}
        onClose={() => setChosen(null)}
        maxWidth="6xl"
        className="p-6 !max-w-[69rem]"
        pushHistory
      >
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
          {t('recurring.createTitle')}
        </h2>
        {chosen && (
          <ScheduledTransactionForm
            templateTransaction={billTemplate(chosen)}
            initialFrequency={chosen.frequency}
            initialNextDueDate={chosen.nextDueDate}
            onSuccess={() => {
              setChosen(null);
              setReloadKey((k) => k + 1);
            }}
            onCancel={() => setChosen(null)}
          />
        )}
      </Modal>
    </section>
  );
}
