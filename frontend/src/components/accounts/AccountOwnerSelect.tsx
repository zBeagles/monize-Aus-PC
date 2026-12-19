'use client';

import { forwardRef, type SelectHTMLAttributes } from 'react';
import { useTranslations } from 'next-intl';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import { Select } from '@/components/ui/Select';
import type { HouseholdMember } from '@/types/household-member';

interface AccountOwnerSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  members: HouseholdMember[];
  error?: string;
}

/**
 * Who owns the account (docs/specs/household-members.md): one household
 * member, or joint. Shown only once the household has members, so a reader
 * who keeps one person's money never sees it.
 */
export const AccountOwnerSelect = forwardRef<HTMLSelectElement, AccountOwnerSelectProps>(
  ({ members, error, ...props }, ref) => {
    const t = useTranslations('accounts');
    if (members.length === 0) return null;
    const options = [
      { value: '', label: t('form.ownerJoint') },
      ...members.map((m) => ({ value: m.id, label: m.name })),
    ];
    return (
      <div>
        <div className="flex items-center gap-1 mb-1">
          <label
            htmlFor="select-account-owner"
            className="block text-sm font-medium text-gray-700 dark:text-gray-300"
          >
            {t('form.owner')}
          </label>
          <InfoTooltip text={t('form.ownerHelp')} placement="top" usePortal />
        </div>
        <Select id="select-account-owner" ref={ref} options={options} error={error} {...props} />
      </div>
    );
  },
);
AccountOwnerSelect.displayName = 'AccountOwnerSelect';
