'use client';

import { useTranslations } from 'next-intl';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';

interface AutoSignToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
}

/** Whether this entry's amount takes the sign of its category. */
export function AutoSignToggle({ checked, onChange }: AutoSignToggleProps) {
  const t = useTranslations('transactions');
  const label = t('form.autoSignToggle');
  return (
    <div className="mt-1 flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
      <ToggleSwitch size="sm" checked={checked} onChange={onChange} label={label} />
      <span>{label}</span>
    </div>
  );
}
