'use client';

import { useTranslations } from 'next-intl';

/** How many rows the import leaves out because an earlier import holds them. */
export function AlreadyImportedNotice({ count }: { count: number }) {
  const t = useTranslations('import');
  if (count === 0) return null;
  return (
    <p className="mb-4 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 p-3 text-sm text-blue-700 dark:text-blue-300">
      {t('frollo.alreadyImported', { count })}
    </p>
  );
}
