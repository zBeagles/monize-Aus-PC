'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { payeesApi } from '@/lib/payees';
import { getErrorMessage } from '@/lib/errors';
import { AliasMatch } from '@/types/payee';

interface AliasMatchMergeDialogProps {
  /** The payee the new alias belongs to. */
  payeeId: string;
  /** Existing payees the alias matches; the dialog is closed when empty. */
  matches: AliasMatch[];
  onClose: () => void;
  onMerged?: () => void;
}

/** Offers to merge the existing payees a new alias matches into its payee. */
export function AliasMatchMergeDialog({ payeeId, matches, onClose, onMerged }: AliasMatchMergeDialogProps) {
  const t = useTranslations('payees');
  const [isMerging, setIsMerging] = useState(false);

  const handleMerge = async () => {
    if (isMerging) return;
    setIsMerging(true);
    let merged = 0;
    try {
      // One at a time: each merge is its own transaction, and a failure stops
      // the run with the earlier ones kept.
      for (const match of matches) {
        await payeesApi.mergePayees({
          targetPayeeId: payeeId,
          sourcePayeeId: match.id,
          addAsAlias: false,
        });
        merged += 1;
      }
      toast.success(t('aliases.matches.merged', { count: merged }));
    } catch (error) {
      toast.error(getErrorMessage(error, t('merge.toasts.failed')));
    } finally {
      setIsMerging(false);
      if (merged > 0) onMerged?.();
      onClose();
    }
  };

  return (
    <ConfirmDialog
      isOpen={matches.length > 0}
      variant="warning"
      title={t('aliases.matches.title')}
      message={t('aliases.matches.message', { count: matches.length })}
      confirmLabel={isMerging ? t('merge.merging') : t('aliases.matches.confirm')}
      cancelLabel={t('aliases.matches.cancel')}
      onConfirm={handleMerge}
      // A run already started is not cancelled by closing, so closing waits.
      onCancel={() => {
        if (!isMerging) onClose();
      }}
    >
      <ul className="max-h-48 overflow-y-auto list-disc pl-5 text-sm text-gray-700 dark:text-gray-300">
        {matches.map((match) => (
          <li key={match.id}>{match.name}</li>
        ))}
      </ul>
    </ConfirmDialog>
  );
}
