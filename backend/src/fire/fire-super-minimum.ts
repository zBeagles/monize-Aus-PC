import { FireMinimumWithdrawal } from "./fire-types";

/**
 * The least that must be paid out each year from super in pension phase
 * (docs/specs/fire-projection.md, section 4d): a share of the balance as the
 * year opens, by the age the person is then. The rate is that of the highest
 * `fromAge` reached; below the lowest there is no minimum.
 */
export function minimumWithdrawalRate(
  rates: readonly FireMinimumWithdrawal[],
  age: number,
): number {
  return (
    rates.reduce<FireMinimumWithdrawal | null>(
      (best, r) =>
        r.fromAge <= age && (best === null || r.fromAge > best.fromAge)
          ? r
          : best,
      null,
    )?.rate ?? 0
  );
}
