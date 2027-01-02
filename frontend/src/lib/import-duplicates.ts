import type { ImportDuplicateAction } from '@/types/import-preview';

/**
 * The decisions a person makes about the possible duplicates of an import
 * (docs/specs/import-duplicate-review.md section 3), whatever the source. Pure
 * and keyed by an opaque row key; which rows are possible duplicates, and what
 * the keys are, is the source's business.
 *
 * Beside the four actions the server knows, a preview offers `except` (add the
 * row to the exceptions). The default is `keep`.
 */
export type DuplicateChoice = ImportDuplicateAction | 'except';

/** The person's decisions, by row key. A row that is not here has its source's default. */
export type DuplicateChoices = ReadonlyMap<string, DuplicateChoice>;

/** The order the choices are offered in, whatever subset a row allows. */
const CHOICE_ORDER: readonly DuplicateChoice[] = [
  'keep',
  'merge',
  'replace',
  'import',
  'except',
];

/**
 * The choices a row offers: the actions the server allows for its pair, plus
 * the source's own (`except`), in one stable order.
 */
export function duplicateOptions(
  allowed: readonly ImportDuplicateAction[],
  extra: readonly 'except'[] = [],
): DuplicateChoice[] {
  const offered = new Set<DuplicateChoice>([...allowed, ...extra]);
  return CHOICE_ORDER.filter((choice) => offered.has(choice));
}

/** What the person decided about `key`, or `fallback`; a choice the row no longer offers falls back too. */
export function duplicateChoiceOf(
  choices: DuplicateChoices,
  key: string,
  fallback: DuplicateChoice,
  options?: readonly DuplicateChoice[],
): DuplicateChoice {
  const choice = choices.get(key);
  if (choice === undefined) return fallback;
  return options === undefined || options.includes(choice) ? choice : fallback;
}

export function withDuplicateChoice(
  choices: DuplicateChoices,
  key: string,
  choice: DuplicateChoice,
): DuplicateChoices {
  return new Map(choices).set(key, choice);
}

/** Drops the decisions about keys a fresh answer no longer offers. */
export function pruneDuplicateChoices(
  choices: DuplicateChoices,
  keys: readonly string[],
): DuplicateChoices {
  const wanted = new Set(keys);
  return new Map([...choices].filter(([key]) => wanted.has(key)));
}

/** A decimal string from the API as a number, or null when there is none or it is unreadable. */
export function previewAmount(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
