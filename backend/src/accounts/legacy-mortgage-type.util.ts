/**
 * The mortgage type of an account snapshot written before today's schema, for
 * the two paths that replay one into it: a backup restore and an action-history
 * undo. Such a snapshot may name the dropped `is_canadian_mortgage` /
 * `is_variable_rate` columns, carry no type, or carry the removed
 * `CANADIAN_FIXED` type. The last two become `ANNUITY`; any other stored value
 * is passed through unchecked, and the CHECK refuses a bad one.
 *
 * This module is the one place in `src/` that names the legacy flags.
 */
function mortgageTypeOfSnapshot(mortgageType: unknown): unknown {
  return mortgageType === null ||
    mortgageType === undefined ||
    mortgageType === "CANADIAN_FIXED"
    ? "ANNUITY"
    : mortgageType;
}

/** The legacy flag columns, which today's schema no longer has. */
const LEGACY_FLAG_COLUMNS = ["is_canadian_mortgage", "is_variable_rate"];
const LEGACY_FLAG_PROPERTIES = ["isCanadianMortgage", "isVariableRate"];

/**
 * A backup's `accounts` row (snake_case) with `mortgage_type` resolved and the
 * legacy flag columns removed. A new object; the input is not mutated.
 */
export function withResolvedMortgageTypeColumn(
  row: Record<string, unknown>,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {
    ...row,
    mortgage_type: mortgageTypeOfSnapshot(row.mortgage_type),
  };
  for (const column of LEGACY_FLAG_COLUMNS) delete resolved[column];
  return resolved;
}

/**
 * An action-history account snapshot (camelCase) with `mortgageType` resolved
 * and the legacy flag properties removed. A new object; the input is not
 * mutated. A snapshot without `accountType` is not a whole row, so its type is
 * left as it is (absent leaves the stored column alone on an update).
 */
export function withResolvedMortgageTypeProperty(
  snapshot: Record<string, unknown>,
): Record<string, unknown> {
  const resolved: Record<string, unknown> =
    "accountType" in snapshot
      ? {
          ...snapshot,
          mortgageType: mortgageTypeOfSnapshot(snapshot.mortgageType),
        }
      : { ...snapshot };
  for (const property of LEGACY_FLAG_PROPERTIES) delete resolved[property];
  return resolved;
}
