'use client';

import { ToggleSwitch } from '@/components/ui/ToggleSwitch';

interface SettingSwitchRowProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

/** A switch followed by its visible name. */
export function SettingSwitchRow({ label, checked, disabled, onChange }: SettingSwitchRowProps) {
  return (
    <div className="flex items-center gap-2">
      <ToggleSwitch checked={checked} onChange={onChange} disabled={disabled} label={label} />
      <span className="text-sm text-gray-900 dark:text-gray-100">{label}</span>
    </div>
  );
}
