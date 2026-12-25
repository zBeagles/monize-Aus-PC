'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { MultiSelect } from '@/components/ui/MultiSelect';
import { NumericInput } from '@/components/ui/NumericInput';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { getCategorySelectOptions } from '@/lib/categoryUtils';
import type { Category } from '@/types/category';
import type { TaxEstimateAmountField, TaxEstimateInputs } from '@/types/tax-estimate';

const PAID_FIELDS: TaxEstimateAmountField[] = ['extraTaxWithheld', 'paygInstalments'];
const INCOME_FIELDS: TaxEstimateAmountField[] = ['extraIncome', 'netCapitalGain', 'extraDeductions'];
const OTHER_FIELDS: TaxEstimateAmountField[] = [
  'reportableSuper',
  'reportableFringeBenefits',
  'netInvestmentLoss',
];

interface TaxEstimateFormProps {
  inputs: TaxEstimateInputs;
  categories: Category[];
  isSaving: boolean;
  onSubmit: (inputs: TaxEstimateInputs) => void;
}

/**
 * The facts the ledger cannot hold (docs/specs/tax-estimate.md section 3).
 * Mounted afresh for each year and person, so its state starts from theirs.
 */
export function TaxEstimateForm({ inputs, categories, isSaving, onSubmit }: TaxEstimateFormProps) {
  const t = useTranslations('taxes.estimate.form');
  const [values, setValues] = useState(inputs);
  const set = <K extends keyof TaxEstimateInputs>(key: K, value: TaxEstimateInputs[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));
  const categoryOptions = useMemo(() => getCategorySelectOptions(categories), [categories]);

  const amount = (field: TaxEstimateAmountField) => (
    <CurrencyInput
      key={field}
      label={t(field)}
      allowNegative={false}
      value={values[field]}
      onChange={(v) => set(field, v ?? 0)}
    />
  );
  const toggle = (
    key: 'privateHospitalCover' | 'hasSpouse' | 'studyLoan' | 'earnsWages' | 'projectToFullYear',
  ) => (
    <div className="flex items-center gap-3">
      <ToggleSwitch checked={values[key]} onChange={(v) => set(key, v)} label={t(key)} />
      <span className="text-sm text-gray-700 dark:text-gray-300">{t(key)}</span>
    </div>
  );
  const heading = (key: 'paidHeading' | 'incomeHeading' | 'circumstancesHeading') => (
    <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{t(key)}</h2>
  );

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(values);
      }}
    >
      <section className="space-y-3">
        {heading('paidHeading')}
        <MultiSelect
          label={t('withheldCategories')}
          options={categoryOptions}
          value={values.withheldCategoryIds}
          onChange={(ids) => set('withheldCategoryIds', ids)}
          placeholder={t('withheldPlaceholder')}
          showSearch
        />
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('withheldHelp')}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{PAID_FIELDS.map(amount)}</div>
      </section>

      <section className="space-y-3">
        {heading('incomeHeading')}
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('fullYearHelp')}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{INCOME_FIELDS.map(amount)}</div>
        {toggle('earnsWages')}
        {values.earnsWages && (
          <>
            <CurrencyInput
              label={t('workRelatedDeductions')}
              allowNegative={false}
              value={values.workRelatedDeductions ?? undefined}
              onChange={(v) => set('workRelatedDeductions', v ?? null)}
            />
            <p className="text-sm text-gray-500 dark:text-gray-400">{t('workRelatedHelp')}</p>
          </>
        )}
        {toggle('projectToFullYear')}
      </section>

      <section className="space-y-3">
        {heading('circumstancesHeading')}
        {toggle('privateHospitalCover')}
        {toggle('hasSpouse')}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {values.hasSpouse && (
            <CurrencyInput
              label={t('spouseIncome')}
              allowNegative={false}
              value={values.spouseIncome}
              onChange={(v) => set('spouseIncome', v ?? 0)}
            />
          )}
          <NumericInput
            label={t('dependentChildren')}
            decimalPlaces={0}
            min={0}
            max={20}
            value={values.dependentChildren}
            onChange={(v) => set('dependentChildren', v ?? 0)}
          />
        </div>
        {toggle('studyLoan')}
        {values.studyLoan && (
          <CurrencyInput
            label={t('studyLoanBalance')}
            allowNegative={false}
            value={values.studyLoanBalance ?? undefined}
            onChange={(v) => set('studyLoanBalance', v ?? null)}
          />
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{OTHER_FIELDS.map(amount)}</div>
        <CurrencyInput
          label={t('concessionalContributions')}
          allowNegative={false}
          value={values.concessionalContributions ?? undefined}
          onChange={(v) => set('concessionalContributions', v ?? null)}
        />
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('concessionalHelp')}</p>
      </section>

      <Button type="submit" disabled={isSaving}>
        {t('submit')}
      </Button>
    </form>
  );
}
