'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ExportImportCard } from '@/components/email-receipts/ExportImportCard';
import { FrolloUploadCard } from '@/components/import/FrolloUploadCard';
import { SEGMENTED_GROUP_CLASS, segmentClass } from '@/components/ui/segmented-control';
import { useAuthStore } from '@/store/authStore';

const SOURCES = ['file', 'receipts', 'frollo'] as const;
type Source = (typeof SOURCES)[number];

/** `?source=` of `/import`, so a link can open the PayPal/Amazon or Frollo screen. */
function sourceFromParam(param: string | null | undefined): Source {
  if (param === 'paypal' || param === 'amazon') return 'receipts';
  return param === 'frollo' ? 'frollo' : 'file';
}

interface ImportSourceScreenProps {
  isLoading: boolean;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** The ordinary bank and money file upload. */
  children: React.ReactNode;
}

/**
 * The first screen of Import Transactions: which kind of file is being
 * imported. PayPal and Amazon exports go to the receipts importer (they annotate
 * transactions, they do not add them), so a delegate, whom that API refuses, is
 * not offered them. A Frollo export goes to the ordinary wizard.
 */
export function ImportSourceScreen({ isLoading, onFileSelect, children }: ImportSourceScreenProps) {
  const t = useTranslations('import.sources');
  const searchParams = useSearchParams();
  const isDelegateView = useAuthStore((s) => !!s.actingAsUserId);
  const [chosen, setChosen] = useState<Source>(() => sourceFromParam(searchParams?.get('source')));

  const options = SOURCES.filter((option) => option !== 'receipts' || !isDelegateView);
  const source = options.includes(chosen) ? chosen : 'file';

  return (
    <div className="space-y-6">
      <div className="flex justify-center">
        <div role="group" aria-label={t('label')} className={SEGMENTED_GROUP_CLASS}>
          {options.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={source === option}
              disabled={isLoading}
              onClick={() => setChosen(option)}
              className={segmentClass(source === option)}
            >
              {t(option)}
            </button>
          ))}
        </div>
      </div>

      {source === 'file' && children}
      {source === 'receipts' && (
        <div className="max-w-xl mx-auto space-y-3">
          <ExportImportCard />
          <p className="text-sm text-gray-600 dark:text-gray-400">
            <Link href="/email-receipts?tab=emails" className="font-medium text-blue-700 hover:underline dark:text-blue-400">
              {t('reviewReceipts')}
            </Link>
          </p>
        </div>
      )}
      {source === 'frollo' && <FrolloUploadCard isLoading={isLoading} onFileSelect={onFileSelect} />}
    </div>
  );
}
