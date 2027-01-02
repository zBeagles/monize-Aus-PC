'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

interface FrolloUploadCardProps {
  isLoading: boolean;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

/** Picks a Frollo CSV; the wizard recognises its headings and matches its accounts. */
export function FrolloUploadCard({ isLoading, onFileSelect }: FrolloUploadCardProps) {
  const t = useTranslations('import.sources.frolloCard');
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <Card padding="md" as="section" className="max-w-xl mx-auto space-y-4">
      <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('description')}</p>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={onFileSelect}
        disabled={isLoading}
        aria-label={t('fileLabel')}
        className="sr-only"
        tabIndex={-1}
      />
      <Button type="button" isLoading={isLoading} onClick={() => inputRef.current?.click()}>
        {t('chooseFile')}
      </Button>
    </Card>
  );
}
