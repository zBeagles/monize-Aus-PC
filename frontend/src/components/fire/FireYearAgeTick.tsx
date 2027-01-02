'use client';

import { useTranslations } from 'next-intl';
import { chartColors } from '@/lib/chart-colors';

interface FireYearAgeTickProps {
  x?: number;
  y?: number;
  payload?: { value: number };
  /** A year and the oldest person's age in it; every other year follows. */
  retireYear: number;
  retireAge: number;
}

/** A year on a chart's axis, with the oldest person's age beneath it. */
export function FireYearAgeTick({ x, y, payload, retireYear, retireAge }: FireYearAgeTickProps) {
  const t = useTranslations('fire.stress');
  if (!payload) return null;
  return (
    <text x={x} y={y} textAnchor="middle" fill={chartColors.axis} fontSize={12}>
      <tspan x={x} dy="0.8em">
        {payload.value}
      </tspan>
      <tspan x={x} dy="1.2em">
        {t('ageTick', { age: String(retireAge + payload.value - retireYear) })}
      </tspan>
    </text>
  );
}
