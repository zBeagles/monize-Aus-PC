'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { TABLE_BODY_CLASS } from '@/components/ui/Table';
import { payeesApi } from '@/lib/payees';
import { createLogger } from '@/lib/logger';
import { getErrorMessage } from '@/lib/errors';

const logger = createLogger('IgnoredPayeeWords');

/** The server's bound on one term. */
const TERM_MAX_LENGTH = 100;

interface IgnoredPayeeWordsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

/** The words removed from imported payee names. Each change saves at once. */
export function IgnoredPayeeWordsDialog({ isOpen, onClose }: IgnoredPayeeWordsDialogProps) {
  const t = useTranslations('payees.ignoredWords');
  const tc = useTranslations('common');
  // Null until the stored list has arrived: saving replaces the whole list, so
  // nothing can be added or removed over a list that was never read.
  const [terms, setTerms] = useState<string[] | null>(null);
  const [draft, setDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    payeesApi
      .getIgnoredTerms()
      .then(setTerms)
      .catch((error) => {
        toast.error(getErrorMessage(error, t('toasts.loadFailed')));
        logger.error(error);
      });
  }, [isOpen, t]);

  const save = async (next: string[]): Promise<boolean> => {
    setIsSaving(true);
    try {
      setTerms(await payeesApi.setIgnoredTerms(next));
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.saveFailed')));
      logger.error(error);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault();
    const term = draft.trim();
    if (!term || terms === null) return;
    if (await save([...terms, term])) setDraft('');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('title')}
      maxWidth="lg"
      padding="md"
      pushHistory
      footer={
        <Button type="button" variant="outline" onClick={onClose}>
          {tc('close')}
        </Button>
      }
    >
      <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">{t('description')}</p>
      <form onSubmit={handleAdd} className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label={t('inputLabel')}
            value={draft}
            maxLength={TERM_MAX_LENGTH}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={terms === null || isSaving || !draft.trim()}>
          {t('add')}
        </Button>
      </form>
      {terms !== null && terms.length === 0 && (
        <p className="mt-4 text-sm text-gray-500 dark:text-gray-400">{t('empty')}</p>
      )}
      {terms !== null && terms.length > 0 && (
        <ul className={`mt-4 ${TABLE_BODY_CLASS}`}>
          {terms.map((term) => (
            <li key={term} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0 break-words text-gray-900 dark:text-gray-100">{term}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSaving}
                aria-label={t('remove', { term })}
                onClick={() => void save(terms.filter((other) => other !== term))}
              >
                {tc('delete')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
