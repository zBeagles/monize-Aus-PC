'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { suggestionsApi } from '@/lib/suggestions';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import type { DismissedSuggestion, SuggestionKind, SuggestionList } from '@/types/suggestion';

const logger = createLogger('Suggestions');

/**
 * One kind of suggestion list with its dismiss and restore writes. `list` is
 * null until loaded, and a failed load is `failed`, never an empty list.
 */
export function useSuggestions<T extends { key: string }>(
  kind: SuggestionKind,
  fetchList: () => Promise<SuggestionList<T>>,
) {
  const t = useTranslations('suggestions');
  const [list, setList] = useState<SuggestionList<T> | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const latest = useRef(0);

  const reload = useCallback(() => {
    const run = async () => {
      const request = ++latest.current;
      try {
        const data = await fetchList();
        if (request !== latest.current) return;
        setList(data);
        setFailed(false);
      } catch (error) {
        if (request !== latest.current) return;
        setFailed(true);
        logger.error(error);
      }
    };
    return run();
  }, [fetchList]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const write = async (key: string, work: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await work();
      await reload();
    } catch (error) {
      toast.error(getErrorMessage(error, t('saveFailed')));
      logger.error(error);
    } finally {
      setBusyKey(null);
    }
  };

  return {
    list,
    failed,
    busyKey,
    reload,
    dismiss: (s: T) => write(s.key, () => suggestionsApi.dismiss(kind, s.key)),
    restore: (d: DismissedSuggestion<T>) => write(d.suggestion.key, () => suggestionsApi.restore(d.id)),
  };
}
