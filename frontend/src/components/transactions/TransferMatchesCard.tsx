'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useDateFormat } from '@/hooks/useDateFormat';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { showErrorToast } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import { transactionsApi } from '@/lib/transactions';
import { useAuthStore } from '@/store/authStore';
import type { TransferMatch } from '@/types/transaction';
import toast from 'react-hot-toast';

const logger = createLogger('TransferMatches');
const COLLAPSED_COUNT = 3;

interface TransferMatchesCardProps {
  /** Changes whenever the register re-reads, so the list follows the ledger. */
  reloadKey: unknown;
  /** Called after a link, so the page re-reads the rows it changed. */
  onLinked: () => void;
  /** Opens one side of a pair in the transaction window, to read before linking. */
  onView: (transactionId: string) => void;
}

/**
 * Pairs of existing transactions that look like one transfer recorded in two
 * accounts, offered for linking. A suggestion only: nothing changes until the
 * user says so. Renders nothing when there is nothing to suggest.
 */
export function TransferMatchesCard({ reloadKey, onLinked, onView }: TransferMatchesCardProps) {
  const t = useTranslations('transactions');
  const { formatCurrency } = useNumberFormat();
  const { formatDate } = useDateFormat();
  // A delegate has no access to this route.
  const isActing = useAuthStore((state) => !!state.actingAsUserId);
  const [matches, setMatches] = useState<TransferMatch[]>([]);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [linking, setLinking] = useState<string | null>(null);

  useEffect(() => {
    if (isActing) return;
    let stale = false;
    const load = async () => {
      try {
        const found = await transactionsApi.getTransferMatches();
        if (!stale) setMatches(found);
      } catch (err) {
        logger.error('Failed to load transfer matches:', err);
        // A failed look claims nothing either way.
        if (!stale) setMatches([]);
      }
    };
    void load();
    return () => {
      stale = true;
    };
  }, [reloadKey, isActing]);

  const link = async (match: TransferMatch) => {
    setLinking(match.from.id);
    try {
      await transactionsApi.linkTransferMatch(match);
      toast.success(t('transferMatch.linked'));
      setMatches((current) => current.filter((m) => m.from.id !== match.from.id));
      onLinked();
    } catch (err) {
      showErrorToast(err, t('transferMatch.linkFailed'));
    } finally {
      setLinking(null);
    }
  };

  const open = matches.filter((m) => !dismissed.has(`${m.from.id}:${m.to.id}`));
  if (isActing || open.length === 0) return null;
  const visible = showAll ? open : open.slice(0, COLLAPSED_COUNT);

  return (
    <Card className="mb-6 p-4" data-testid="transfer-matches">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
        {t('transferMatch.title')}
      </h3>
      <p className="mb-3 mt-0.5 text-xs text-gray-500 dark:text-gray-400">
        {t('transferMatch.subtitle')}
      </p>
      <ul className="space-y-2">
        {visible.map((match) => (
          <li
            key={match.from.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-gray-50 px-3 py-2 dark:bg-gray-700/40"
          >
            <span className="text-sm text-gray-700 dark:text-gray-200">
              {t('transferMatch.pair', {
                amount: formatCurrency(match.to.amount, match.to.currencyCode),
                from: match.from.accountName,
                fromDate: formatDate(match.from.transactionDate),
                to: match.to.accountName,
                toDate: formatDate(match.to.transactionDate),
              })}
            </span>
            <span className="flex flex-wrap gap-2">
              {[match.from, match.to].map((side) => (
                <Button key={side.id} size="sm" variant="outline" onClick={() => onView(side.id)}>
                  {t('transferMatch.view', { account: side.accountName })}
                </Button>
              ))}
              <Button
                size="sm"
                onClick={() => void link(match)}
                disabled={linking !== null}
              >
                {linking === match.from.id ? t('transferMatch.linking') : t('transferMatch.link')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setDismissed((current) => new Set(current).add(`${match.from.id}:${match.to.id}`))
                }
              >
                {t('transferMatch.dismiss')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      {open.length > COLLAPSED_COUNT && (
        <button
          type="button"
          className="mt-3 text-sm underline"
          onClick={() => setShowAll((current) => !current)}
        >
          {showAll ? t('transferMatch.showFewer') : t('transferMatch.showAll', { count: open.length })}
        </button>
      )}
    </Card>
  );
}
