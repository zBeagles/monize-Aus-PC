'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { payeesApi } from '@/lib/payees';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import type { Payee } from '@/types/payee';

const logger = createLogger('DeleteUnusedPayees');

interface DeleteUnusedPayeesDialogProps {
  /** The page's payees, read with their usage counts. */
  payees: Payee[];
  onClose: () => void;
  onSuccess: () => void;
}

/** An unknown usage count is not zero, so such a payee is never offered. */
const isUnused = (p: Payee) => p.usageCount === 0 && (p.aliasCount ?? 0) === 0;

export function DeleteUnusedPayeesDialog({ payees, onClose, onSuccess }: DeleteUnusedPayeesDialogProps) {
  const t = useTranslations('payees');
  const tc = useTranslations('common');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [isDeleting, setIsDeleting] = useState(false);

  const candidates = payees.filter(isUnused);
  const selected = candidates.filter((p) => !excluded.has(p.id));

  const toggle = (id: string) => {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const { deleted } = await payeesApi.deleteUnusedPayees(selected.map((p) => p.id));
      toast.success(t('deleteUnused.toasts.deleted', { count: deleted }));
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, t('deleteUnused.toasts.failed')));
      logger.error(error);
    } finally {
      setIsDeleting(false);
      // Also after a failure: an earlier batch may already be deleted.
      onSuccess();
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => {
        if (!isDeleting) onClose();
      }}
      maxWidth="lg"
      title={t('deleteUnused.title')}
      description={candidates.length > 0 ? t('deleteUnused.description') : t('deleteUnused.empty')}
      className="p-6 overflow-hidden flex flex-col"
      footer={
        <div className="ml-auto flex gap-3">
          <Button variant="secondary" onClick={onClose} disabled={isDeleting}>
            {tc('cancel')}
          </Button>
          <Button variant="danger" onClick={handleDelete} disabled={isDeleting || selected.length === 0}>
            {isDeleting ? t('deleteUnused.deleting') : t('deleteUnused.confirm', { count: selected.length })}
          </Button>
        </div>
      }
    >
      {candidates.length > 0 && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mb-2 flex gap-3">
            <Button variant="ghost" size="sm" onClick={() => setExcluded(new Set())}>
              {t('deleteUnused.selectAll')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setExcluded(new Set(candidates.map((p) => p.id)))}>
              {t('deleteUnused.selectNone')}
            </Button>
          </div>
          <ul className="space-y-1">
            {candidates.map((p) => (
              <li key={p.id}>
                <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    className="rounded border-gray-300 dark:border-gray-600"
                    checked={!excluded.has(p.id)}
                    onChange={() => toggle(p.id)}
                  />
                  {p.name}
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
