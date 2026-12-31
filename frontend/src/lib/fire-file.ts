import { downloadBlob } from "./download";
import { pickedAccountIds } from "./fire";
import {
  FIRE_RETURN_MIX_KEYS,
  MAX_FIRE_ADJUSTMENTS,
  MAX_FIRE_PEOPLE,
  MAX_FIRE_TAX_BRACKETS,
} from "@/types/fire";
import type { FireInputs, FirePersonInputs } from "@/types/fire";
import type { Account } from "@/types/account";

/** The marker that tells a FIRE scenario file from any other JSON. */
export const FIRE_FILE_FORMAT = "monize-fire-scenario";
export const FIRE_FILE_VERSION = 1;
/** A scenario is a few kilobytes; anything near this is not one. */
export const MAX_FIRE_FILE_BYTES = 1024 * 1024;

export interface FireScenarioFile {
  format: typeof FIRE_FILE_FORMAT;
  version: number;
  name: string;
  inputs: FireInputs;
  /** The names of the picked accounts, so another install can match them by name. */
  accounts?: FireFileAccount[];
}

export interface FireFileAccount {
  id: string;
  name: string;
}

export type FireFileErrorReason =
  | "tooLarge"
  | "notJson"
  | "notScenario"
  | "newerVersion"
  | "invalidInputs";

export class FireFileError extends Error {
  constructor(public readonly reason: FireFileErrorReason) {
    super(reason);
    this.name = "FireFileError";
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): boolean =>
  typeof v === "number" && Number.isFinite(v);

/** The shape check only; the server still validates every bound when the inputs are projected or saved. */
function looksLikeInputs(v: unknown): v is FireInputs {
  if (!isRecord(v)) return false;
  const { people, adjustments, taxBrackets, returnMix } = v;
  if (
    !Array.isArray(people) ||
    people.length < 1 ||
    people.length > MAX_FIRE_PEOPLE
  )
    return false;
  if (
    !people.every(
      (p) =>
        isRecord(p) &&
        typeof p.name === "string" &&
        typeof p.birthDate === "string",
    )
  ) {
    return false;
  }
  if (!Array.isArray(adjustments) || adjustments.length > MAX_FIRE_ADJUSTMENTS)
    return false;
  if (!Array.isArray(taxBrackets) || taxBrackets.length > MAX_FIRE_TAX_BRACKETS)
    return false;
  if (
    !isRecord(returnMix) ||
    !FIRE_RETURN_MIX_KEYS.every((k) => isNum(returnMix[k]))
  )
    return false;
  if (v.oneOffAmounts !== undefined && !Array.isArray(v.oneOffAmounts))
    return false;
  if (v.mortgage !== null && !isRecord(v.mortgage)) return false;
  return [
    "annualExpenses",
    "inflationRate",
    "growthRateAccumulation",
    "growthRateBridge",
    "growthRateRetirement",
  ].every((k) => isNum(v[k]));
}

export function buildFireScenarioFile(
  name: string,
  inputs: FireInputs,
  accounts: Account[] | null = null,
): FireScenarioFile {
  const byId = new Map((accounts ?? []).map((a) => [a.id, a.name]));
  const named = [...new Set(pickedAccountIds(inputs))].flatMap((id) => {
    const accountName = byId.get(id);
    return accountName ? [{ id, name: accountName }] : [];
  });
  return {
    format: FIRE_FILE_FORMAT,
    version: FIRE_FILE_VERSION,
    name,
    inputs,
    accounts: named,
  };
}

/** Parse the text of a scenario file; throws a FireFileError naming why it was refused. */
export function parseFireScenarioFile(text: string): {
  name: string;
  inputs: FireInputs;
  accounts: FireFileAccount[];
} {
  if (text.length > MAX_FIRE_FILE_BYTES) throw new FireFileError("tooLarge");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new FireFileError("notJson");
  }
  if (
    !isRecord(data) ||
    data.format !== FIRE_FILE_FORMAT ||
    typeof data.version !== "number"
  ) {
    throw new FireFileError("notScenario");
  }
  if (data.version > FIRE_FILE_VERSION) throw new FireFileError("newerVersion");
  if (!looksLikeInputs(data.inputs)) throw new FireFileError("invalidInputs");
  const name =
    typeof data.name === "string" ? data.name.trim().slice(0, 100) : "";
  const accounts = Array.isArray(data.accounts)
    ? data.accounts.filter(
        (a): a is FireFileAccount =>
          isRecord(a) && typeof a.id === "string" && typeof a.name === "string",
      )
    : [];
  return { name, inputs: data.inputs, accounts };
}

function fileNameFor(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `fire-scenario-${slug || "unsaved"}.json`;
}

export function downloadFireScenarioFile(
  name: string,
  inputs: FireInputs,
  accounts: Account[] | null,
): void {
  const body = JSON.stringify(
    buildFireScenarioFile(name, inputs, accounts),
    null,
    2,
  );
  downloadBlob(
    new Blob([body], { type: "application/json" }),
    fileNameFor(name),
  );
}

/**
 * Point the file's picked accounts at this install's accounts: the same id
 * first, else the one account with the same name. An account with neither is
 * dropped and named in `unmatched`, so the person can pick it again; a pick
 * is never kept as an id that names nothing here.
 */
export function matchFileAccounts(
  inputs: FireInputs,
  fileAccounts: FireFileAccount[],
  accounts: Account[],
): { inputs: FireInputs; unmatched: string[] } {
  const ids = new Set(accounts.map((a) => a.id));
  const nameOf = new Map(fileAccounts.map((a) => [a.id, a.name]));
  const unmatched: string[] = [];
  const resolve = (id: string): string | null => {
    if (ids.has(id)) return id;
    const name = nameOf.get(id);
    const same =
      name === undefined
        ? []
        : accounts.filter((a) => a.name.toLowerCase() === name.toLowerCase());
    if (same.length === 1) return same[0].id;
    const label = name ?? id;
    if (!unmatched.includes(label)) unmatched.push(label);
    return null;
  };
  const seen = new Set<string>();
  const resolveAll = (list: string[] | undefined): string[] | undefined =>
    list?.flatMap((id) => {
      const found = resolve(id);
      if (found === null || seen.has(found)) return [];
      seen.add(found);
      return [found];
    });
  const people = inputs.people.map((p): FirePersonInputs => {
    const next = { ...p };
    if (p.nonSuperAccountIds)
      next.nonSuperAccountIds = resolveAll(p.nonSuperAccountIds);
    if (p.superAccountIds) next.superAccountIds = resolveAll(p.superAccountIds);
    return next;
  });
  const pension = inputs.agePension;
  const agePension = pension && {
    ...pension,
    ...(pension.homeAccountId && {
      homeAccountId: resolveAll([pension.homeAccountId])?.[0] ?? null,
    }),
    ...(pension.exemptAccountIds && {
      exemptAccountIds: resolveAll(pension.exemptAccountIds),
    }),
    ...(pension.otherAssetAccountIds && {
      otherAssetAccountIds: resolveAll(pension.otherAssetAccountIds),
    }),
  };
  return {
    inputs: {
      ...inputs,
      people,
      ...(agePension && { agePension }),
      // Apart from the other picks: while the pension is off a loan may also
      // sit in its lists, and must not vanish from here for it.
      ...(inputs.homeLoanAccountIds && {
        homeLoanAccountIds: [
          ...new Set(inputs.homeLoanAccountIds.map(resolve)),
        ].filter((id): id is string => id !== null),
      }),
    },
    unmatched,
  };
}
