'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

interface TransferMatchDialogProps {
  /** The message naming the matching transaction; null keeps the dialog shut. */
  message: string | null;
  onLink: () => void;
  onCreate: () => void;
  /** Closing the dialog saves nothing. */
  onClose: () => void;
}

/** Asks whether a transfer should use the transaction already in the other account. */
export function TransferMatchDialog({ message, onLink, onCreate, onClose }: TransferMatchDialogProps) {
  const t = useTranslations('transactions');
  return (
    <Modal
      isOpen={message !== null}
      onClose={onClose}
      maxWidth="md"
      className="p-6"
      title={t('transferMatch.dialogTitle')}
    >
      <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{message}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onCreate}>
          {t('transferMatch.createNew')}
        </Button>
        <Button onClick={onLink}>{t('transferMatch.linkExisting')}</Button>
      </div>
    </Modal>
  );
}
