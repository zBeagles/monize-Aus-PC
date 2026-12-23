'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DateInput } from '@/components/ui/DateInput';
import { useFinancialToday } from '@/hooks/useFinancialToday';

interface CloseAccountDialogProps {
  message: string;
  isClosing: boolean;
  /** `closedDate` is the chosen day, YYYY-MM-DD. */
  onConfirm: (closedDate: string) => void;
  onCancel: () => void;
}

/**
 * Asks before closing an account, and for the day it closed. Mounted only while
 * open, so each account starts at today. The server holds the date's bounds
 * (`AccountsService.close`) and its refusal names the last transaction.
 */
export function CloseAccountDialog({ message, isClosing, onConfirm, onCancel }: CloseAccountDialogProps) {
  const t = useTranslations('accounts');
  const tc = useTranslations('common');
  const today = useFinancialToday();
  const [chosenDate, setChosenDate] = useState<string | null>(null);

  return (
    <ConfirmDialog
      isOpen
      title={t('confirmDialog.closeTitle')}
      message={message}
      confirmLabel={isClosing ? t('confirmDialog.closeConfirmLoading') : t('confirmDialog.closeConfirm')}
      cancelLabel={tc('cancel')}
      variant="warning"
      onConfirm={() => onConfirm(chosenDate || today)}
      onCancel={onCancel}
    >
      <DateInput
        label={t('confirmDialog.closeDate')}
        value={chosenDate ?? today}
        onDateChange={setChosenDate}
      />
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{t('confirmDialog.closeDateNote')}</p>
    </ConfirmDialog>
  );
}
