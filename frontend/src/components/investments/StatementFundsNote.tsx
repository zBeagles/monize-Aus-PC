'use client';

import { useTranslations } from 'next-intl';
import { useDateFormat } from '@/hooks/useDateFormat';
import type { StatementFund } from '@/types/net-worth';

interface StatementFundsNoteProps {
  /** `PortfolioPeriodResult.statementFunds`; nothing is drawn without any. */
  funds: readonly StatementFund[] | undefined;
  className?: string;
}

/**
 * How current the super in a return is.
 *
 * Super tracked by statement balance earns nothing between statements as far as
 * the ledger knows, so a return that counts it is only as fresh as each fund's
 * last recorded balance (`docs/specs/superannuation.md` 5f). Every surface that
 * prints such a return shows this beside it.
 */
export function StatementFundsNote({ funds, className }: StatementFundsNoteProps) {
  const t = useTranslations('investments');
  const { formatDate } = useDateFormat();
  if (!funds || funds.length === 0) return null;
  return (
    <span
      className={`block text-xs text-gray-500 dark:text-gray-400 ${className ?? ''}`}
      data-testid="statement-funds-note"
    >
      {t('statementFunds.note', {
        funds: funds
          .map(({ name, lastStatementDate }) =>
            lastStatementDate === null
              ? t('statementFunds.never', { name })
              : t('statementFunds.dated', { name, date: formatDate(lastStatementDate) }),
          )
          .join(', '),
      })}
    </span>
  );
}
