'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import toast from 'react-hot-toast';
import { PageHeader } from '@/components/layout/PageHeader';
import { PageLayout } from '@/components/layout/PageLayout';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { tabId, tabPanelId, Tabs } from '@/components/ui/Tabs';
import { useFinancialToday } from '@/hooks/useFinancialToday';
import { accountsApi } from '@/lib/accounts';
import { fireApi, refusalReason, returnMixIsComplete, withRuleDefaults } from '@/lib/fire';
import { superannuationApi } from '@/lib/superannuation';
import type { Account } from '@/types/account';
import type { SuperannuationFund } from '@/types/superannuation';
import { getErrorMessage } from '@/lib/errors';
import { createLogger } from '@/lib/logger';
import type { FireInputs, FireProjection, FireScenario } from '@/types/fire';
import { FireAdjustmentsSection } from './FireAdjustmentsSection';
import { FireAgePensionSection } from './FireAgePensionSection';
import { FireAnalysisView } from './FireAnalysisView';
import { FireAssumptionsSection } from './FireAssumptionsSection';
import { FireLifeStages } from './FireLifeStages';
import { FirePeopleSection } from './FirePeopleSection';
import { FireProgressCard } from './FireProgressCard';
import { FireProjectionChart } from './FireProjectionChart';
import { FireScenarioBar } from './FireScenarioBar';
import { FireScenarioComparison } from './FireScenarioComparison';
import { FireSummaryCard } from './FireSummaryCard';
import { FireTaxSection } from './FireTaxSection';
import { FireYearTable } from './FireYearTable';

const logger = createLogger('FirePlanner');

/** How long typing pauses before the projection is recomputed. */
const PROJECTION_DEBOUNCE_MS = 400;

/**
 * The scenario the person saved last, so the page reopens on the values they
 * entered rather than on whichever scenario sorts first by name.
 */
function mostRecentlySaved(scenarios: FireScenario[]): FireScenario | null {
  return scenarios.reduce<FireScenario | null>(
    (best, s) => (best === null || Date.parse(s.updatedAt) > Date.parse(best.updatedAt) ? s : best),
    null,
  );
}

interface ProjectionState {
  /** The inputs the projection was computed from, serialised. */
  key: string;
  /** The inputs themselves, so the table labels the changes this projection used. */
  inputs: FireInputs;
  projection: FireProjection | null;
  failed: boolean;
  /** The server's reason when it refused, such as an account it cannot value. */
  message: string | null;
  /** When this answer arrived, an ISO instant. */
  at: string;
}

/**
 * The FIRE planner: the owner's assumptions, the projection the server
 * computes from them, and saved scenarios. The projection belongs to the
 * inputs that produced it, so a slow answer to an older draft is dropped.
 */
export function FirePlanner() {
  const t = useTranslations('fire');
  const today = useFinancialToday();
  const [tab, setTab] = useState<'planner' | 'analysis'>('planner');
  const tabs = [
    { key: 'planner', label: t('tabs.planner') },
    { key: 'analysis', label: t('tabs.analysis') },
  ] as const;
  const startYear = Number(today.slice(0, 4));
  const [defaults, setDefaults] = useState<FireInputs | null>(null);
  const [scenarios, setScenarios] = useState<FireScenario[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FireInputs | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [result, setResult] = useState<ProjectionState | null>(null);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  // The owner's super funds, which split the two account pickers. Empty until
  // loaded or when the load fails, so the pickers then offer every account.
  const [superFunds, setSuperFunds] = useState<SuperannuationFund[]>([]);
  // Bumped by the Refresh button: asks for the projection again even though
  // nothing was typed, and marks the one on screen as being refreshed.
  const [refreshCount, setRefreshCount] = useState(0);
  const [refreshedFor, setRefreshedFor] = useState(0);

  // The account pickers are extra: a failed load leaves them disabled and
  // says so, while the typed amounts keep working.
  useEffect(() => {
    let cancelled = false;
    accountsApi
      .getAll(true)
      .then((list) => {
        // The server values the owner's own accounts, not ones shared to them.
        if (!cancelled) setAccounts(list.filter((a) => !a.isJoint));
      })
      .catch((error) => {
        if (!cancelled) logger.error(error);
      });
    superannuationApi
      .listFunds()
      .then((funds) => {
        if (!cancelled) setSuperFunds(funds);
      })
      .catch((error) => {
        if (!cancelled) logger.error(error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fireApi.getDefaults(), fireApi.listScenarios()])
      .then(([defaultInputs, saved]) => {
        if (cancelled) return;
        setDefaults(defaultInputs);
        setScenarios(saved);
        const last = mostRecentlySaved(saved);
        setSelectedId(last ? last.id : null);
        setDraft(last ? withRuleDefaults(last.inputs, defaultInputs) : defaultInputs);
      })
      .catch((error) => {
        if (cancelled) return;
        logger.error(error);
        setLoadFailed(true);
        toast.error(getErrorMessage(error, t('toasts.loadFailed')));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const draftKey = useMemo(() => (draft ? JSON.stringify(draft) : ''), [draft]);
  const canProject = draft !== null && returnMixIsComplete(draft);

  useEffect(() => {
    if (!draft || !canProject) return;
    let cancelled = false;
    const key = draftKey;
    const inputs = draft;
    const forRefresh = refreshCount;
    const timer = setTimeout(() => {
      fireApi
        .project(draft)
        .then((projection) => {
          if (cancelled) return;
          setResult({ key, inputs, projection, failed: false, message: null, at: new Date().toISOString() });
          setRefreshedFor(forRefresh);
        })
        .catch((error) => {
          if (cancelled) return;
          logger.error(error);
          setResult({
            key,
            inputs,
            projection: null,
            failed: true,
            message: refusalReason(error),
            at: new Date().toISOString(),
          });
          setRefreshedFor(forRefresh);
        });
    }, PROJECTION_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draft, draftKey, canProject, refreshCount]);

  const selectScenario = (id: string | null) => {
    setSelectedId(id);
    const scenario = scenarios.find((s) => s.id === id);
    if (!defaults) return;
    setDraft(scenario ? withRuleDefaults(scenario.inputs, defaults) : defaults);
  };

  const onImported = (inputs: FireInputs) => {
    setSelectedId(null);
    setDraft(defaults ? withRuleDefaults(inputs, defaults) : inputs);
  };

  const onSaved = (saved: FireScenario) => {
    setScenarios((list) =>
      [...list.filter((s) => s.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)),
    );
    setSelectedId(saved.id);
  };

  const onDeleted = (id: string) => {
    setScenarios((list) => list.filter((s) => s.id !== id));
    setSelectedId(null);
    if (defaults) setDraft(defaults);
  };

  // A projection shown is always the current draft's or, while the next one is
  // computed, the last one; a failure is said, never drawn as an empty chart.
  const projection = result?.projection ?? null;
  const stale = result !== null && result.key !== draftKey;
  const refreshing = stale || refreshedFor !== refreshCount;

  return (
    <PageLayout>
      <main className="px-4 sm:px-6 lg:px-12 pt-6 pb-8 space-y-6">
        <PageHeader title={t('title')} subtitle={t('subtitle')} help="fire" />
        {loadFailed ? (
          <p className="text-sm text-red-600 dark:text-red-400" role="alert">
            {t('loadFailed')}
          </p>
        ) : !draft || !defaults ? (
          <LoadingSpinner text={t('loading')} />
        ) : (
          <>
            <FireScenarioBar
              scenarios={scenarios}
              selectedId={selectedId}
              inputs={draft}
              accounts={accounts}
              onSelect={selectScenario}
              onImported={onImported}
              onSaved={onSaved}
              onDeleted={onDeleted}
            />
            <Tabs tabs={tabs} value={tab} onChange={setTab} idPrefix="fire" ariaLabel={t('tabs.label')} />
            {tab === 'planner' ? (
              <div
                role="tabpanel"
                id={tabPanelId('fire', 'planner')}
                aria-labelledby={tabId('fire', 'planner')}
                className="space-y-6"
              >
                <FireScenarioComparison scenarios={scenarios} />
                <FireProgressCard scenarios={scenarios} selectedId={selectedId} />
                {!canProject ? (
                  <p className="text-sm text-amber-700 dark:text-amber-300" role="status">
                    {t('cannotProject')}
                  </p>
                ) : result?.failed && !stale ? (
                  <p className="text-sm text-red-600 dark:text-red-400" role="alert">
                    {result.message ?? t('projectionFailed')}
                  </p>
                ) : projection ? (
                  <div className={stale ? 'opacity-60 transition-opacity motion-reduce:transition-none' : ''}>
                    <div className="space-y-6">
                      <FireSummaryCard summary={projection.summary} />
                      <FireProjectionChart projection={projection} />
                    </div>
                  </div>
                ) : (
                  <LoadingSpinner text={t('projecting')} />
                )}
                <FirePeopleSection
                  inputs={draft}
                  onChange={setDraft}
                  newPerson={defaults.people[0]}
                  accounts={accounts}
                  superFunds={superFunds}
                  linkedBalances={projection && !stale ? projection.linkedBalances : null}
                />
                <FireAssumptionsSection
                  inputs={draft}
                  onChange={setDraft}
                  accounts={accounts}
                  linkedHomeLoans={projection && !stale ? projection.linkedHomeLoans : null}
                />
                <FireAdjustmentsSection inputs={draft} onChange={setDraft} startYear={startYear} />
                <FireAgePensionSection
                  inputs={draft}
                  onChange={setDraft}
                  defaults={defaults}
                  accounts={accounts}
                  linkedOtherAssets={projection && !stale ? projection.linkedOtherAssets : null}
                  superFunds={superFunds}
                />
                <FireTaxSection inputs={draft} onChange={setDraft} defaults={defaults} />
                {projection && result && (
                  <FireYearTable
                    projection={projection}
                    adjustments={result.inputs.adjustments}
                    names={result.inputs.people.map((p) => p.name)}
                    inflationRate={result.inputs.inflationRate}
                    onRefresh={() => setRefreshCount((n) => n + 1)}
                    refreshedAt={result.at}
                    refreshing={refreshing}
                  />
                )}
              </div>
            ) : (
              <div
                role="tabpanel"
                id={tabPanelId('fire', 'analysis')}
                aria-labelledby={tabId('fire', 'analysis')}
                className="space-y-6"
              >
                <FireLifeStages inputs={draft} onChange={setDraft} startYear={startYear} />
                <FireAnalysisView inputs={draft} />
              </div>
            )}
          </>
        )}
      </main>
    </PageLayout>
  );
}
