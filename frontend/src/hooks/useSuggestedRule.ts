'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { suggestionsApi } from '@/lib/suggestions';
import { ruleFromSuggestion } from '@/lib/suggestion-prefill';
import { createLogger } from '@/lib/logger';
import type { TransactionRule } from '@/types/transaction-rule';

const logger = createLogger('SuggestedRule');

/**
 * The unsaved rule for a suggestion key, looked up among the current and the
 * dismissed suggestions. A key that no longer resolves leaves a blank editor,
 * with a message saying so.
 */
export function useSuggestedRule(key: string | undefined) {
  const t = useTranslations('suggestions');
  const [found, setFound] = useState<{ template: TransactionRule | null; dismissalId?: string } | null>(null);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await suggestionsApi.getRules();
        const dismissed = list.dismissed.find((d) => d.suggestion.key === key);
        const suggestion = dismissed?.suggestion ?? list.suggestions.find((s) => s.key === key);
        if (cancelled) return;
        if (!suggestion || suggestion.type === 'payee-category') throw new Error('Suggestion not found');
        setFound({
          template: ruleFromSuggestion(suggestion, t('rules.ruleName', { name: suggestion.payeeName })),
          dismissalId: dismissed?.id,
        });
      } catch (error) {
        if (cancelled) return;
        logger.error(error);
        toast.error(t('loadFailed'));
        setFound({ template: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, t]);

  const dismissalId = found?.dismissalId;
  // The new rule covers it; forgetting the dismissal is tidying only.
  const forget = useCallback(async () => {
    if (dismissalId) {
      await suggestionsApi.restore(dismissalId).catch((error) => logger.error(error));
    }
  }, [dismissalId]);

  return { loading: Boolean(key) && found === null, template: found?.template ?? null, forget };
}
