'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { MouseEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

interface AutoSignNoticeDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** The category whose setting converted the amount; its own page opens from the link. */
  categoryId?: string;
}

/**
 * Shown when a category's Automatic sign converts the amount typed. Says so,
 * and links to the category's own page and to the switch that turns the
 * notice off.
 */
export function AutoSignNoticeDialog({ isOpen, onClose, categoryId }: AutoSignNoticeDialogProps) {
  const t = useTranslations('transactions');
  const router = useRouter();
  const categoryHref = categoryId ? `/categories/${categoryId}` : '/categories';
  const settingHref = '/settings#preferences';

  // Close, then navigate in the app's router: a plain link inside the modal
  // did not open its page in the Windows app.
  const go = (href: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onClose();
    router.push(href);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="sm" className="p-6" title={t('form.autoSignNotice.title')}>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{t('form.autoSignNotice.message')}</p>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        <a
          href={categoryHref}
          onClick={go(categoryHref)}
          className="text-blue-600 hover:underline dark:text-blue-400"
        >
          {t('form.autoSignNotice.categoryLink')}
        </a>
        {' · '}
        <a
          href={settingHref}
          onClick={go(settingHref)}
          className="text-blue-600 hover:underline dark:text-blue-400"
        >
          {t('form.autoSignNotice.settingLink')}
        </a>
      </p>
      <div className="flex justify-end">
        <Button onClick={onClose}>{t('form.autoSignNotice.okButton')}</Button>
      </div>
    </Modal>
  );
}
