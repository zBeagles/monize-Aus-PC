'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS } from '@/components/ui/Card';
import { DateInput } from '@/components/ui/DateInput';
import { Input } from '@/components/ui/Input';
import { MultiSelect, type MultiSelectOption } from '@/components/ui/MultiSelect';
import { useNumberFormat } from '@/hooks/useNumberFormat';
import { isLiabilityAccountType, type Account } from '@/types/account';
import { accountsInUse } from '@/lib/fire';
import type { SuperannuationFund } from '@/types/superannuation';
import { MoneyField, PercentField, WholeField } from './FireFields';
import { MAX_FIRE_LINKED_ACCOUNTS, MAX_FIRE_PEOPLE, type FireInputs, type FirePersonInputs } from '@/types/fire';

interface FirePeopleSectionProps {
  inputs: FireInputs;
  onChange: (inputs: FireInputs) => void;
  /** Today's figures for a second person, from the server's defaults. */
  newPerson: FirePersonInputs;
  /** The owner's Monize accounts to pick from; null when they could not be loaded. */
  accounts: Account[] | null;
  /** The owner's super funds; they split the two account boxes. Empty when none or unknown. */
  superFunds: SuperannuationFund[];
  /** What each person's picked accounts are worth now, from the last projection; null while unknown. */
  linkedBalances: { nonSuper: number; super: number }[] | null;
}

/**
 * The accounts a box can offer: every asset account (or every type `offered`
 * says yes to), open ones first, and
 * any closed one already picked so a saved choice is never silently dropped.
 * What is already picked is listed first, ticked, so it is easy to find and
 * take off; a picked account Monize no longer has is listed too, under
 * `missingLabel`, so it can still be removed.
 */
export function accountOptions(
  accounts: Account[],
  picked: string[],
  missingLabel: string,
  offered: (type: Account['accountType']) => boolean = (type) => !isLiabilityAccountType(type),
  inBox: (account: Account) => boolean = () => true,
): MultiSelectOption[] {
  const known = new Set(accounts.map((a) => a.id));
  const listed = accounts
    .filter((a) => picked.includes(a.id) || (inBox(a) && offered(a.accountType) && !a.isClosed))
    .sort((a, b) => Number(a.isClosed) - Number(b.isClosed) || a.name.localeCompare(b.name))
    .map((a): MultiSelectOption => ({ value: a.id, label: a.name }));
  const pickedSet = new Set(picked);
  const first = [
    ...listed.filter((o) => pickedSet.has(o.value)),
    ...picked.filter((id) => !known.has(id)).map((id): MultiSelectOption => ({ value: id, label: missingLabel })),
  ];
  const rest = listed.filter((o) => !pickedSet.has(o.value));
  return [
    ...first.map((o, i) => (i === first.length - 1 && rest.length > 0 ? { ...o, separatorAfter: true } : o)),
    ...rest,
  ];
}

/**
 * The account ids a super fund owns: its investment account (the fund itself)
 * and the cash account paired with it. The outside-super box leaves both out;
 * the super box offers only the fund accounts.
 */
export function fundAccountIds(funds: SuperannuationFund[]): { fundIds: Set<string>; cashIds: Set<string> } {
  return {
    fundIds: new Set(funds.map((f) => f.accountId)),
    cashIds: new Set(funds.flatMap((f) => (f.linkedAccountId ? [f.linkedAccountId] : []))),
  };
}

/**
 * Which accounts a box offers, given the fund and paired-cash ids. The super
 * box offers funds and their cash; the outside-super box offers the rest.
 */
export function boxFilter(
  box: 'nonSuper' | 'super',
  fundIds: ReadonlySet<string>,
  cashIds: ReadonlySet<string>,
): (account: Account) => boolean {
  return box === 'super'
    ? (a) => fundIds.has(a.id) || cashIds.has(a.id)
    : (a) => !fundIds.has(a.id) && !cashIds.has(a.id);
}

/** Each person's balances, salary and super rates; one or two people. */
export function FirePeopleSection({
  inputs,
  onChange,
  newPerson,
  accounts,
  superFunds,
  linkedBalances,
}: FirePeopleSectionProps) {
  const t = useTranslations('fire.people');
  const { formatCurrency } = useNumberFormat();
  // An account counts once: what another box already holds is not offered here.
  const taken = accountsInUse(inputs);
  const { fundIds, cashIds } = fundAccountIds(superFunds);
  const optionsFor = (picked: string[], box: 'nonSuper' | 'super') => {
    if (!accounts) return [];
    // Outside super offers everything except a fund's own accounts; the super
    // box offers the funds and their paired cash accounts. What a box already
    // holds always stays in its list (even in the wrong box), so a saved pick
    // can be unticked here.
    const inBox = boxFilter(box, fundIds, cashIds);
    return accountOptions(accounts, picked, t('accountMissing'), undefined, inBox).filter(
      (o) => picked.includes(o.value) || !taken.has(o.value),
    );
  };
  const linkedNote = (index: number, slot: 'nonSuper' | 'super', picked: string[]) => {
    if (picked.length === 0) return null;
    const value = linkedBalances?.[index]?.[slot];
    return value === undefined ? t('linkedPending') : t('linkedValue', { amount: formatCurrency(value) });
  };

  const setPerson = (index: number, changes: Partial<FirePersonInputs>) =>
    onChange({
      ...inputs,
      people: inputs.people.map((p, i) => (i === index ? { ...p, ...changes } : p)),
    });

  const addPerson = () => onChange({ ...inputs, people: [...inputs.people, newPerson] });

  const removeSecond = () =>
    onChange({
      ...inputs,
      people: inputs.people.slice(0, 1),
      firstPersonInvestmentShare: 1,
      // An income change for the person removed would name nobody.
      adjustments: inputs.adjustments.filter((a) => a.kind === 'EXPENSE' || a.person === 0),
    });

  return (
    <section className={`${CARD_CLASS} p-4`}>
      <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t('title')}</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t('help')}</p>
      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {inputs.people.map((person, index) => (
          <fieldset key={index} className="space-y-3">
            <legend className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {t('personLegend', { number: index + 1 })}
            </legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                id={`fire-person-${index}-name`}
                label={t('name')}
                value={person.name}
                maxLength={60}
                onChange={(e) => setPerson(index, { name: e.target.value })}
              />
              <div>
                <label
                  htmlFor={`fire-person-${index}-birth`}
                  className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1"
                >
                  {t('birthDate')}
                </label>
                <DateInput
                  id={`fire-person-${index}-birth`}
                  value={person.birthDate}
                  onDateChange={(date) => setPerson(index, { birthDate: date })}
                />
              </div>
              <div>
                <MultiSelect
                  label={t('nonSuperAccounts')}
                  placeholder={accounts ? t('noAccountsPicked') : t('accountsUnavailable')}
                  options={optionsFor(person.nonSuperAccountIds ?? [], 'nonSuper')}
                  value={person.nonSuperAccountIds ?? []}
                  disabled={!accounts}
                  showSearch
                  onChange={(ids) =>
                    setPerson(index, { nonSuperAccountIds: ids.slice(0, MAX_FIRE_LINKED_ACCOUNTS) })
                  }
                />
                {linkedNote(index, 'nonSuper', person.nonSuperAccountIds ?? []) && (
                  <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
                    {linkedNote(index, 'nonSuper', person.nonSuperAccountIds ?? [])}
                  </p>
                )}
              </div>
              <div>
                <MultiSelect
                  label={t('superAccounts')}
                  placeholder={accounts ? t('noAccountsPicked') : t('accountsUnavailable')}
                  options={optionsFor(person.superAccountIds ?? [], 'super')}
                  value={person.superAccountIds ?? []}
                  disabled={!accounts}
                  showSearch
                  onChange={(ids) => setPerson(index, { superAccountIds: ids.slice(0, MAX_FIRE_LINKED_ACCOUNTS) })}
                />
                {linkedNote(index, 'super', person.superAccountIds ?? []) && (
                  <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
                    {linkedNote(index, 'super', person.superAccountIds ?? [])}
                  </p>
                )}
              </div>
              <MoneyField
                label={t('nonSuperBalance')}
                value={person.nonSuperBalance}
                onChange={(v) => setPerson(index, { nonSuperBalance: v })}
              />
              <MoneyField
                label={t('superBalance')}
                value={person.superBalance}
                onChange={(v) => setPerson(index, { superBalance: v })}
              />
              <MoneyField
                label={t('salary')}
                value={person.salary}
                onChange={(v) => setPerson(index, { salary: v })}
              />
              <MoneyField
                label={t('otherIncome')}
                value={person.otherIncome}
                allowNegative
                onChange={(v) => setPerson(index, { otherIncome: v })}
              />
              <PercentField
                label={t('employerSuperRate')}
                value={person.employerSuperRate}
                onChange={(v) => setPerson(index, { employerSuperRate: v })}
              />
              <PercentField
                label={t('salarySacrificeRate')}
                value={person.salarySacrificeRate}
                onChange={(v) => setPerson(index, { salarySacrificeRate: v })}
              />
              <PercentField
                label={t('nonConcessionalRate')}
                value={person.nonConcessionalRate}
                onChange={(v) => setPerson(index, { nonConcessionalRate: v })}
              />
              <WholeField
                label={t('preservationAgeOverride')}
                value={person.preservationAgeOverride}
                min={40}
                max={80}
                onChange={(v) => setPerson(index, { preservationAgeOverride: v })}
              />
            </div>
          </fieldset>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        {inputs.people.length < MAX_FIRE_PEOPLE ? (
          <Button variant="outline" onClick={addPerson}>
            {t('addPerson')}
          </Button>
        ) : (
          <>
            <div className="w-full sm:w-48">
              <PercentField
                label={t('firstPersonShare')}
                value={inputs.firstPersonInvestmentShare}
                onChange={(v) => onChange({ ...inputs, firstPersonInvestmentShare: v })}
              />
            </div>
            <Button variant="outline" onClick={removeSecond}>
              {t('removePerson')}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
