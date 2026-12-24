'use client';

import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { NumericInput } from '@/components/ui/NumericInput';
import { roundToDecimals } from '@/lib/format';

/** An emptied entry field means nothing entered: zero. */
function entered(value: number | undefined): number {
  return value === undefined ? 0 : value;
}

interface PercentFieldProps {
  label: string;
  /** A fraction: 0.08 is shown as 8. */
  value: number;
  onChange: (fraction: number) => void;
  allowNegative?: boolean;
}

/** A rate entered as a percentage and held as a fraction. */
export function PercentField({ label, value, onChange, allowNegative = false }: PercentFieldProps) {
  return (
    <NumericInput
      label={label}
      suffix="%"
      decimalPlaces={4}
      allowNegative={allowNegative}
      min={allowNegative ? -50 : 0}
      max={100}
      value={roundToDecimals(value * 100, 4)}
      onChange={(v) => onChange(roundToDecimals(entered(v) / 100, 6))}
    />
  );
}

interface MoneyFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  allowNegative?: boolean;
}

/** A figure in today's dollars. */
export function MoneyField({ label, value, onChange, allowNegative = false }: MoneyFieldProps) {
  return (
    <CurrencyInput
      label={label}
      value={value}
      allowNegative={allowNegative}
      allowSignToggle={allowNegative}
      onChange={(v) => onChange(entered(v))}
    />
  );
}

interface WholeFieldProps {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
}

/** A whole number (an age, a year); emptied is null. */
export function WholeField({ label, value, onChange, min, max }: WholeFieldProps) {
  return (
    <NumericInput
      label={label}
      decimalPlaces={0}
      min={min}
      max={max}
      value={value === null ? undefined : value}
      onChange={(v) => onChange(v === undefined ? null : v)}
    />
  );
}
