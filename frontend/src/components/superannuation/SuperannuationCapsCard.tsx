'use client';

import { useTranslations } from 'next-intl';
import { CARD_CLASS } from '@/components/ui/Card';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { UnknownAmount } from '@/components/ui/UnknownAmount';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { clamp } from '@/lib/clamp';
import type { SuperCapUsage, SuperPersonYear, SuperannuationSummary } from '@/types/superannuation';

interface CapRowProps {
  title: string;
  help: string;
  usage: SuperCapUsage;
  currencyCode: string;
}

/** One cap against one person's contributions for the year, as the server added them. */
function CapRow({ title, help, usage, currencyCode }: CapRowProps) {
  const t = useTranslations('taxes.superannuation');
  const { formatCurrency } = useNumberFormat();
  const over = usage.remaining !== null && usage.remaining < 0;
  const shown = usage.total ?? usage.knownSubtotal;
  const percent = usage.cap > 0 ? clamp((shown / usage.cap) * 100, 0, 100) : 0;
  return (
    <div>
      <div className="flex items-center gap-1">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">{title}</h3>
        <InfoTooltip text={help} />
      </div>
      <p className="mt-1 text-xl font-bold text-gray-900 dark:text-gray-100">
        {usage.total === null ? (
          <UnknownAmount reasonText={t('caps.foreignFund')} />
        ) : (
          formatCurrency(usage.total, currencyCode)
        )}
        <span className="ml-2 text-sm font-normal text-gray-500 dark:text-gray-400">
          {t('caps.ofCap', { cap: formatCurrency(usage.cap, currencyCode) })}
        </span>
      </p>
      <div
        className="mt-2 h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700"
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
      >
        <div
          className={`h-2 rounded-full ${over ? 'bg-red-500' : 'bg-blue-600 dark:bg-blue-500'}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className={`mt-1 text-sm ${over ? 'text-red-600 dark:text-red-400' : 'text-gray-600 dark:text-gray-400'}`}>
        {usage.remaining === null
          ? t('caps.knownSubtotal', { amount: formatCurrency(usage.knownSubtotal, currencyCode) })
          : over
            ? t('caps.over', { amount: formatCurrency(-usage.remaining, currencyCode) })
            : t('caps.remaining', { amount: formatCurrency(usage.remaining, currencyCode) })}
      </p>
    </div>
  );
}

interface PersonCapsProps {
  person: SuperPersonYear;
  currencyCode: string;
  /** False for a household with no owners: one card, no heading, as before. */
  showHeading: boolean;
}

function PersonCaps({ person, currencyCode, showHeading }: PersonCapsProps) {
  const t = useTranslations('taxes.superannuation');
  const heading = person.name ?? t('people.unassigned');
  const prefix = showHeading ? `${heading}: ` : '';
  return (
    <section className={`${CARD_CLASS} p-4`} aria-label={showHeading ? heading : undefined}>
      {showHeading && (
        <div className="mb-3">
          <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">{heading}</h3>
          {person.householdMemberId === null && (
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">{t('people.unassignedHelp')}</p>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <CapRow
          title={`${prefix}${t('caps.concessional')}`}
          help={t('caps.concessionalHelp')}
          usage={person.concessional}
          currencyCode={currencyCode}
        />
        <CapRow
          title={`${prefix}${t('caps.nonConcessional')}`}
          help={t('caps.nonConcessionalHelp')}
          usage={person.nonConcessional}
          currencyCode={currencyCode}
        />
      </div>
    </section>
  );
}

/**
 * The year's room under both caps, for each person (docs/specs/superannuation.md
 * section 5a). Caps belong to a person, so two people's contributions are
 * never shown against one cap.
 */
export function SuperannuationCapsCard({ summary }: { summary: SuperannuationSummary }) {
  const showHeading = summary.people.some((p) => p.householdMemberId !== null);
  return (
    <div className="space-y-4">
      {summary.people.map((person) => (
        <PersonCaps
          key={person.householdMemberId ?? 'unassigned'}
          person={person}
          currencyCode={summary.currencyCode}
          showHeading={showHeading}
        />
      ))}
    </div>
  );
}
