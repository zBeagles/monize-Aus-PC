'use client';

import { useTranslations } from 'next-intl';
import { ArrowDownCircleIcon } from '@heroicons/react/24/outline';
import { LIST_TOOLBAR_BUTTON_CLASS } from '@/components/ui/ListTopToolbar';

/**
 * Steps the register to its next unreconciled row. Drawn in the register's
 * toolbar and again in the pinned bar, so it stays in reach part way down.
 */
export function NextUnreconciledButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations('transactions');
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${LIST_TOOLBAR_BUTTON_CLASS} flex-shrink-0 gap-1`}
      title={t('list.nextUnreconciled.title')}
      aria-label={t('list.nextUnreconciled.title')}
    >
      <ArrowDownCircleIcon className="w-4 h-4" aria-hidden="true" />
      <span className="hidden sm:inline">{t('list.nextUnreconciled.button')}</span>
    </button>
  );
}
