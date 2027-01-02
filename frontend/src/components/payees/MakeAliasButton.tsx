'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Combobox } from '@/components/ui/Combobox';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { payeePickerOptions } from '@/components/payees/withPayeeIcons';
import { notifyAiAction } from '@/lib/aiActionSignal';
import { getErrorMessage } from '@/lib/errors';
import { payeesApi } from '@/lib/payees';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/authStore';
import type { Payee } from '@/types/payee';

interface MakeAliasButtonProps {
  /** The name in the payee field, which becomes the alias. */
  name: string;
  payees: Payee[];
  /**
   * The alias is saved and `payee` is the one the name now stands for.
   * `removedPayeeId` is set when the name was a payee of its own, which was
   * merged into `payee`.
   * `unusedIds` are other, unused payees the alias matched, deleted with it.
   */
  onApplied: (payee: Payee, removedPayeeId?: string, unusedIds?: string[]) => void;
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
  const actingAsDelegate = useAuthStore((s) => s.actingAsUserId) !== null;

  const alias = name.trim();
  const own = payees.find((p) => sameName(p.name, alias));
  const others = payees.filter((p) => p.id !== own?.id && p.isActive !== false);

  const open = () => {
    setTarget({ id: '', name: '' });
    setIsOpen(true);
  };

  const typed = target.name.trim();
  const chosen =
    others.find((p) => p.id === target.id) ?? others.find((p) => sameName(p.name, typed));

  const confirm = async () => {
    if (saving) return;
    if (!typed || sameName(typed, alias)) {
      toast.error(t('makeAlias.chooseOther'));
      return;
    }
    setSaving(true);
    try {
      const { payee, mergedPayeeId, removedPayeeIds } = await payeesApi.makeAlias({
        alias,
        ...(chosen ? { targetPayeeId: chosen.id } : { newPayeeName: typed }),
      });
      toast.success(
        t(mergedPayeeId ? 'makeAlias.merged' : 'makeAlias.done', {
          name: alias,
          payee: payee.name,
        }),
      );
      setIsOpen(false);
      if (removedPayeeIds?.length) {
        onApplied(payee, mergedPayeeId ?? undefined, removedPayeeIds);
      } else {
        onApplied(payee, mergedPayeeId ?? undefined);
      }
      // The register and its payee lists are read again.
      notifyAiAction();
    } catch (error) {
      toast.error(getErrorMessage(error, t('makeAlias.failed')));
    } finally {
      setSaving(false);
    }
  };

  // The alias endpoint is the owner's alone.
  if (actingAsDelegate) return null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={open}
        disabled={!alias}
        title={t('makeAlias.title')}
        className={cn('flex-shrink-0 whitespace-nowrap px-2.5! text-xs!', className)}
      >
        {t('makeAlias.button')}
      </Button>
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
          {typed && !sameName(typed, alias) && (
            <p className="mt-2 text-sm text-gray-700 dark:text-gray-300">
              {chosen
                ? t('makeAlias.willUse', { payee: chosen.name })
                : t('makeAlias.willCreate', { payee: typed })}
            </p>
          )}
          {alias.includes('*') && (
            <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">{t('makeAlias.wildcard')}</p>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
