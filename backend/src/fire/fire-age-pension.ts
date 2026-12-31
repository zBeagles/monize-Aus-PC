import { FireAgePensionInputs } from "./fire-types";

/**
 * The Age Pension (docs/specs/fire-projection.md, section 4c). Pure
 * arithmetic over the owner's own rates and thresholds, all a year and in
 * today's dollars, so indexation keeps them level.
 */

export interface AgePensionYear {
  /** Each person's age in the year. */
  ages: number[];
  /** Investments outside super, the household's. */
  nonSuper: number;
  /** Super that counts: held by someone of pension age or drawing on it. */
  assessedSuper: number;
  /** Each person's gross salary. */
  salaries: number[];
  /** Each person's other income (net rent, a private pension). */
  otherIncomes: number[];
}

/** What deeming says `financialAssets` earn in a year, whatever they really do. */
export function deemedIncome(
  financialAssets: number,
  threshold: number,
  lowerRate: number,
  upperRate: number,
): number {
  const assets = Math.max(0, financialAssets);
  return (
    Math.min(assets, threshold) * lowerRate +
    Math.max(0, assets - threshold) * upperRate
  );
}

/** What the assets test counts: everything but the home and other exempt assets. */
export function assessableAssets(
  rules: FireAgePensionInputs,
  year: Pick<AgePensionYear, "nonSuper" | "assessedSuper">,
): number {
  return (
    year.nonSuper +
    year.assessedSuper +
    rules.otherAssets +
    (rules.otherFinancialAssets ?? 0)
  );
}

/**
 * Each person's Age Pension for the year. The assets test and the income test
 * each reduce the maximum rate and the lower result is paid. Two people are
 * tested as a couple on everything they both own and earn, and each who has
 * reached the qualifying age is paid half the couple's rate.
 */
export function agePensionFor(
  rules: FireAgePensionInputs | undefined,
  year: AgePensionYear,
): number[] {
  const none = year.ages.map(() => 0);
  if (!rules || !rules.applies) return none;
  const eligible = year.ages.map((age) => age >= rules.qualifyingAge);
  if (!eligible.includes(true)) return none;

  const limits = year.ages.length > 1 ? rules.couple : rules.single;
  const financial =
    year.nonSuper + year.assessedSuper + (rules.otherFinancialAssets ?? 0);
  const assets = assessableAssets(rules, year);
  const assetsFree = rules.homeowner
    ? limits.assetsFreeHomeowner
    : limits.assetsFreeNonHomeowner;
  const assetsRate =
    limits.maximumRate - Math.max(0, assets - assetsFree) * rules.assetsTaper;

  const earnings = year.salaries.reduce(
    (total, salary, i) =>
      total + Math.max(0, salary - (eligible[i] ? rules.workBonus : 0)),
    0,
  );
  const other = year.otherIncomes.reduce((t, v) => t + Math.max(0, v), 0);
  const income =
    earnings +
    other +
    deemedIncome(
      financial,
      limits.deemingThreshold,
      rules.deemingLowerRate,
      rules.deemingUpperRate,
    );
  const incomeRate =
    limits.maximumRate -
    Math.max(0, income - limits.incomeFree) * rules.incomeTaper;

  const household = Math.max(0, Math.min(assetsRate, incomeRate));
  return eligible.map((ok) => (ok ? household / year.ages.length : 0));
}
