'use client';

import { useTranslations } from 'next-intl';
import { SEGMENTED_GROUP_CLASS, segmentClass } from '@/components/ui/segmented-control';

/** Which investment accounts the Investments page shows: all, or only one kind. */
export type InvestmentKind = 'all' | 'investments' | 'superannuation';

interface InvestmentKindFilterProps {
  value: InvestmentKind;
  onChange: (kind: InvestmentKind) => void;
}

/**
 * The All / Investments / Superannuation switch above the account picker.
 * Superannuation means the accounts marked as super funds; Investments means
 * the rest.
 */
export function InvestmentKindFilter({ value, onChange }: InvestmentKindFilterProps) {
  const t = useTranslations('investments');
  const kinds: { kind: InvestmentKind; label: string }[] = [
    { kind: 'all', label: t('page.kindAll') },
    { kind: 'investments', label: t('page.kindInvestments') },
    { kind: 'superannuation', label: t('page.kindSuperannuation') },
  ];

  return (
    <div className={SEGMENTED_GROUP_CLASS} role="group" aria-label={t('page.kindFilterLabel')}>
      {kinds.map(({ kind, label }) => (
        <button
          key={kind}
          type="button"
          onClick={() => onChange(kind)}
          aria-pressed={value === kind}
          className={segmentClass(value === kind)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
