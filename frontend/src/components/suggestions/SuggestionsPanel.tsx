'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { useDateFormat } from '@/hooks/useDateFormat';
import type { DismissedSuggestion, SuggestionList } from '@/types/suggestion';

interface SuggestionsPanelProps<T extends { key: string }> {
  title: string;
  subtitle: string;
  /** Null while loading. */
  list: SuggestionList<T> | null;
  failed: boolean;
  onRetry: () => void;
  describe: (suggestion: T) => { heading: string; detail: string };
  /** The control that acts on a suggestion; `dismissalId` set for a dismissed one. */
  act: (suggestion: T, dismissalId?: string) => ReactNode;
  onDismiss: (suggestion: T) => void;
  onRestore: (dismissed: DismissedSuggestion<T>) => void;
  /** The key being dismissed or restored. */
  busyKey: string | null;
}

/**
 * The suggested list and, under it, the collapsible list of dismissed ones,
 * shared by Bills & Deposits and Rules.
 */
export function SuggestionsPanel<T extends { key: string }>({
  title,
  subtitle,
  list,
  failed,
  onRetry,
  describe,
  act,
  onDismiss,
  onRestore,
  busyKey,
}: SuggestionsPanelProps<T>) {
  const t = useTranslations('suggestions');
  const { formatDate } = useDateFormat();

  const row = (suggestion: T, extra: string | null, buttons: ReactNode) => {
    const { heading, detail } = describe(suggestion);
    return (
      <li key={suggestion.key} className="flex flex-wrap items-center justify-between gap-3 py-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{heading}</div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {detail}
            {extra ? ` · ${extra}` : ''}
          </div>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">{buttons}</div>
      </li>
    );
  };

  return (
    <section className="mt-6" aria-label={title}>
      <h2 className="mb-1 text-lg font-semibold text-gray-900 dark:text-gray-100">{title}</h2>
      <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>
      <div className={`${CARD_CLASS} p-4`}>
        {failed ? (
          <div role="alert" className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-gray-500 dark:text-gray-400">{t('loadFailed')}</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t('retry')}
            </Button>
          </div>
        ) : list === null ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('loading')}</p>
        ) : list.suggestions.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('empty')}</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {list.suggestions.map((s) =>
              row(
                s,
                null,
                <>
                  {act(s)}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busyKey === s.key}
                    onClick={() => onDismiss(s)}
                    aria-label={t('dismissAria', { name: describe(s).heading })}
                  >
                    {t('dismiss')}
                  </Button>
                </>,
              ),
            )}
          </ul>
        )}
      </div>
      {list && list.dismissed.length > 0 && (
        <details className={`${CARD_CLASS} mt-3 p-4`}>
          <summary className="cursor-pointer text-sm font-medium text-gray-900 dark:text-gray-100">
            {t('dismissedTitle', { count: list.dismissed.length })}
          </summary>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('dismissedSubtitle')}</p>
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {list.dismissed.map((d) =>
              row(
                d.suggestion,
                t('keptUntil', { date: formatDate(d.expiresAt.slice(0, 10)) }),
                <>
                  {act(d.suggestion, d.id)}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busyKey === d.suggestion.key}
                    onClick={() => onRestore(d)}
                    aria-label={t('restoreAria', { name: describe(d.suggestion).heading })}
                  >
                    {t('restore')}
                  </Button>
                </>,
              ),
            )}
          </ul>
        </details>
      )}
    </section>
  );
}
