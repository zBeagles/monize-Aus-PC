'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { ArrowDownIcon, ArrowUpIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Input } from '@/components/ui/Input';
import { TABLE_BODY_CLASS } from '@/components/ui/Table';
import { useHouseholdMembers } from '@/hooks/useHouseholdMembers';
import { getErrorMessage } from '@/lib/errors';
import { householdMembersApi } from '@/lib/household-members';
import type { HouseholdMember } from '@/types/household-member';

/** `household_members.name VARCHAR(80)`. */
const NAME_MAX = 80;

interface MemberRowProps {
  member: HouseholdMember;
  isFirst: boolean;
  isLast: boolean;
  onMove: (member: HouseholdMember, direction: -1 | 1) => void;
  onRemove: (member: HouseholdMember) => void;
  onRenamed: () => void;
}

function MemberRow({ member, isFirst, isLast, onMove, onRemove, onRenamed }: MemberRowProps) {
  const t = useTranslations('settings.household');
  const [name, setName] = useState(member.name);
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();
  const changed = trimmed !== member.name && trimmed.length > 0;

  const save = async () => {
    setSaving(true);
    try {
      await householdMembersApi.update(member.id, { name: trimmed });
      toast.success(t('toasts.renamed'));
      onRenamed();
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="flex flex-wrap items-end gap-2 py-2">
      <div className="flex-1 min-w-[12rem]">
        <Input
          aria-label={t('nameFor', { name: member.name })}
          value={name}
          maxLength={NAME_MAX}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <span className="text-sm text-gray-500 dark:text-gray-400 pb-2">
        {t('accountCount', { count: member.accountCount })}
      </span>
      {changed && (
        <Button size="sm" onClick={save} isLoading={saving}>
          {t('save')}
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        onClick={() => onMove(member, -1)}
        disabled={isFirst}
        aria-label={t('moveUp', { name: member.name })}
      >
        <ArrowUpIcon className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => onMove(member, 1)}
        disabled={isLast}
        aria-label={t('moveDown', { name: member.name })}
      >
        <ArrowDownIcon className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button size="sm" variant="outline" onClick={() => onRemove(member)}>
        {t('remove')}
      </Button>
    </li>
  );
}

/**
 * The people in the household (docs/specs/household-members.md). Each account
 * can then be given an owner, and the superannuation and tax pages show their
 * figures per person.
 */
export function HouseholdMembersSection() {
  const t = useTranslations('settings.household');
  const { members, loaded, reload } = useHouseholdMembers();
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<HouseholdMember | null>(null);

  const add = async () => {
    const name = newName.trim();
    if (!name) return;
    setAdding(true);
    try {
      await householdMembersApi.create({ name });
      setNewName('');
      reload();
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.saveFailed')));
    } finally {
      setAdding(false);
    }
  };

  /** Swap display positions with the neighbour, numbering everyone 0..n-1. */
  const move = async (member: HouseholdMember, direction: -1 | 1) => {
    const index = members.findIndex((m) => m.id === member.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= members.length) return;
    const order = [...members];
    [order[index], order[target]] = [order[target], order[index]];
    try {
      for (const [position, m] of order.entries()) {
        if (m.sortOrder !== position) {
          await householdMembersApi.update(m.id, { sortOrder: position });
        }
      }
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.saveFailed')));
    } finally {
      reload();
    }
  };

  const confirmRemove = async () => {
    if (!removing) return;
    try {
      await householdMembersApi.remove(removing.id);
      reload();
    } catch (error) {
      toast.error(getErrorMessage(error, t('toasts.removeFailed')));
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div className={`${CARD_CLASS} p-6 mb-6`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1">{t('heading')}</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{t('description')}</p>

      {loaded && members.length === 0 && (
        <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">{t('empty')}</p>
      )}
      {members.length > 0 && (
        <ul className={`mb-4 ${TABLE_BODY_CLASS}`}>
          {members.map((member, i) => (
            <MemberRow
              key={`${member.id}:${member.name}`}
              member={member}
              isFirst={i === 0}
              isLast={i === members.length - 1}
              onMove={move}
              onRemove={setRemoving}
              onRenamed={reload}
            />
          ))}
        </ul>
      )}

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <div className="flex-1 min-w-[12rem]">
          <Input
            label={t('newName')}
            value={newName}
            maxLength={NAME_MAX}
            onChange={(e) => setNewName(e.target.value)}
          />
        </div>
        <Button type="submit" isLoading={adding} disabled={newName.trim().length === 0}>
          {t('add')}
        </Button>
      </form>

      <ConfirmDialog
        isOpen={removing !== null}
        title={t('removeTitle')}
        message={t('removeMessage', {
          name: removing?.name ?? '',
          count: removing?.accountCount ?? 0,
        })}
        confirmLabel={t('remove')}
        variant="danger"
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
