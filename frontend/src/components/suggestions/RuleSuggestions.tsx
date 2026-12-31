'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { buttonClassName } from '@/components/ui/Button';
import { SuggestionsPanel } from '@/components/suggestions/SuggestionsPanel';
import { useSuggestions } from '@/hooks/useSuggestions';
import { suggestionsApi } from '@/lib/suggestions';
import type { RuleSuggestion } from '@/types/suggestion';

/** The new-rule page opened filled in from a suggestion (or a dismissed one). */
export function suggestedRuleHref(key: string): string {
  return `/rules/new?suggestion=${encodeURIComponent(key)}`;
}

/** Suggested and dismissed rules, under the rules list. */
export function RuleSuggestions() {
  const t = useTranslations('suggestions');
  const state = useSuggestions<RuleSuggestion>('rule', suggestionsApi.getRules);

  const describe = (s: RuleSuggestion) => ({
    heading: s.payeeName || s.matchText || '',
    detail: [
      s.type === 'transfer'
        ? t(s.amountSign < 0 ? 'rules.transferTo' : 'rules.transferFrom', {
            account: s.accountName ?? '',
            other: s.linkedAccountName ?? '',
          })
        : t(s.type === 'category' ? 'rules.category' : 'rules.payeeCategory', {
            category: s.categoryName ?? '',
          }),
      t('occurrences', { count: s.occurrences }),
    ].join(' · '),
  });

  return (
    <SuggestionsPanel
      title={t('rules.title')}
      subtitle={t('rules.subtitle')}
      list={state.list}
      failed={state.failed}
      onRetry={state.reload}
      describe={describe}
      busyKey={state.busyKey}
      onDismiss={state.dismiss}
      onRestore={state.restore}
      act={(s) =>
        s.type === 'payee-category' ? (
          <Link href="/payees" className={buttonClassName('primary', 'sm')}>
            {t('rules.openPayees')}
          </Link>
        ) : (
          <Link
            href={suggestedRuleHref(s.key)}
            className={buttonClassName('primary', 'sm')}
            aria-label={t('rules.createAria', { name: describe(s).heading })}
          >
            {t('rules.create')}
          </Link>
        )
      }
    />
  );
}
