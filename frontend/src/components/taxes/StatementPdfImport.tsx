'use client';

import { ChangeEvent, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { getErrorMessage } from '@/lib/errors';
import { investmentTaxStatementsApi } from '@/lib/investment-tax-statements';
import type { StatementPdfReading } from '@/types/investment-tax-statement';

/** Chooses a statement PDF and hands what the app read from it to the form. */
export function StatementPdfImport({ onRead }: { onRead: (reading: StatementPdfReading) => void }) {
  const t = useTranslations('taxes.statements.pdf');
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Cleared so that choosing the same file again reads it again.
    event.target.value = '';
    if (!file) return;
    setReading(true);
    setError(null);
    try {
      onRead(await investmentTaxStatementsApi.readPdf(file));
    } catch (failure) {
      setError(getErrorMessage(failure, t('failed')));
    } finally {
      setReading(false);
    }
  };

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        aria-label={t('button')}
        className="hidden"
        onChange={handleFile}
      />
      <Button type="button" variant="outline" isLoading={reading} onClick={() => input.current?.click()}>
        {t('button')}
      </Button>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('hint')}</p>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
