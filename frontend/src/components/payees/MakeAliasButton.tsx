'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Combobox } from '@/components/ui/Combobox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { payeePickerOptions } from '@/components/payees/withPayeeIcons';
import { notifyAiAction } from '@/lib/aiActionSignal';
import { getErrorMessage } from '@/lib/errors';
import { createPayeeFromName } from '@/lib/payee-create';
import { payeesApi } from '@/lib/payees';
import { cn } from '@/lib/utils';
import type { Payee } from '@/types/payee';

interface MakeAliasButtonProps {
  /** The name in the payee field, which becomes the alias. */
  name: string;
  payees: Payee[];
  /**
   * The alias is saved and `payee` is the one the name now stands for.
   * `removedPayeeId` is set when the name was a payee of its own, which was
   * merged into `payee`.
   */
  onApplied: (payee: Payee, removedPayeeId?: string) => void;
  className?: string;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Makes the payee name on a transaction an alias of another payee, found by
 * search or created from what is typed. A name that is already a payee of its
 * own is merged into the other one, because an alias alone would leave two
 * payees answering to it.
 */
export function MakeAliasButton({ name, payees, onApplied, className }: MakeAliasButtonProps) {
  const t = useTranslations('payees');
  const [isOpen, setIsOpen] = useState(false);
  const [target, setTarget] = useState({ id: '', name: '' });
  const [saving, setSaving] = useState(false);

  const alias = name.trim();
  const own = payees.find((p) => sameName(p.name, alias));
  const others = payees.filter((p) => p.id !== own?.id);

  const open = () => {
    setTarget({ id: '', name: '' });
    setIsOpen(true);
  };

  /** The chosen payee, created when the typed name is nobody's. */
  const resolveTarget = async (): Promise<Payee | null> => {
    const chosen =
      others.find((p) => p.id === target.id) ?? others.find((p) => sameName(p.name, target.name));
    if (chosen) return chosen;
    // Refused before a payee is created, so a taken alias leaves nothing behind.
    const aliases = await payeesApi.getAllAliases();
    if (!own && aliases.some((a) => sameName(a.alias, alias))) {
      toast.error(t('makeAlias.taken', { name: alias }));
      return null;
    }
    const outcome = await createPayeeFromName(target.name);
    if (!outcome) return null;
    if (outcome.kind === 'inactive') {
      toast.error(t('makeAlias.inactive', { name: outcome.payee.name }));
      return null;
    }
    return outcome.payee;
  };

  const confirm = async () => {
    if (saving) return;
    if (!target.name.trim() || sameName(target.name, alias)) {
      toast.error(t('makeAlias.chooseOther'));
      return;
    }
    setSaving(true);
    try {
      const payee = await resolveTarget();
      if (!payee) return;
      if (own) {
        const result = await payeesApi.mergePayees({
          targetPayeeId: payee.id,
          sourcePayeeId: own.id,
          addAsAlias: true,
        });
        // The merge goes ahead when the alias clashes with another one.
        if (result.aliasAdded) {
          toast.success(t('makeAlias.merged', { name: alias, payee: payee.name }));
        } else {
          toast(t('makeAlias.mergedOnly', { name: alias, payee: payee.name }));
        }
      } else {
        await payeesApi.createAlias({ payeeId: payee.id, alias });
        toast.success(t('makeAlias.done', { name: alias, payee: payee.name }));
      }
      setIsOpen(false);
      onApplied(payee, own?.id);
      // The register and its payee lists are read again.
      notifyAiAction();
    } catch (error) {
      toast.error(getErrorMessage(error, t('makeAlias.failed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        disabled={!alias}
        title={t('makeAlias.title')}
        className={cn(
          'flex-shrink-0 flex items-center justify-center px-2.5 text-xs whitespace-nowrap border border-gray-300 dark:border-gray-600 rounded-md text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed',
          className,
        )}
      >
        {t('makeAlias.button')}
      </button>
      {isOpen && (
        <ConfirmDialog
          isOpen
          pushHistory
          variant={own ? 'warning' : 'info'}
          title={t('makeAlias.button')}
          message={
            own ? t('makeAlias.mergeMessage', { name: alias }) : t('makeAlias.message', { name: alias })
          }
          confirmLabel={
            saving ? t('makeAlias.saving') : own ? t('makeAlias.mergeConfirm') : t('makeAlias.button')
          }
          onConfirm={() => void confirm()}
          onCancel={() => {
            if (!saving) setIsOpen(false);
          }}
        >
          <Combobox
            label={t('makeAlias.payeeLabel')}
            aria-label={t('makeAlias.payeeLabel')}
            placeholder={t('makeAlias.placeholder')}
            options={payeePickerOptions(others)}
            value={target.id}
            onChange={(id, typed) => setTarget({ id, name: typed })}
            onCreateNew={(typed) => setTarget({ id: '', name: typed.trim() })}
            allowCustomValue
            openOnFocus={false}
            valueIsId
            usePortal
          />
        </ConfirmDialog>
      )}
    </>
  );
}
