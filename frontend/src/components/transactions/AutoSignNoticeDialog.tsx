'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

interface AutoSignNoticeDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** The category whose setting converted the amount; its own page opens from the link. */
  categoryId?: string;
}

/**
 * Shown once per entry when a category's Automatic sign converts the amount
 * typed. Says so, and links to where the category's setting and the notice's
 * own switch are kept.
 */
export function AutoSignNoticeDialog({ isOpen, onClose, categoryId }: AutoSignNoticeDialogProps) {
  const t = useTranslations('transactions');

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="sm" className="p-6" title={t('form.autoSignNotice.title')}>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{t('form.autoSignNotice.message')}</p>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        <Link
          href={categoryId ? `/categories/${categoryId}` : '/categories'}
          onClick={onClose}
          className="text-blue-600 hover:underline dark:text-blue-400"
        >
          {t('form.autoSignNotice.categoryLink')}
        </Link>
        {' · '}
        <Link
          href="/settings#preferences"
          onClick={onClose}
          className="text-blue-600 hover:underline dark:text-blue-400"
        >
          {t('form.autoSignNotice.settingLink')}
        </Link>
      </p>
      <div className="flex justify-end">
        <Button onClick={onClose}>{t('form.autoSignNotice.okButton')}</Button>
      </div>
    </Modal>
  );
}
