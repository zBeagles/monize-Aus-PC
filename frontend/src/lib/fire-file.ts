import { downloadBlob } from "./download";
import {
  FIRE_RETURN_MIX_KEYS,
  MAX_FIRE_ADJUSTMENTS,
  MAX_FIRE_PEOPLE,
  MAX_FIRE_TAX_BRACKETS,
} from "@/types/fire";
import type { FireInputs } from "@/types/fire";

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
): FireScenarioFile {
  return { format: FIRE_FILE_FORMAT, version: FIRE_FILE_VERSION, name, inputs };
}

/** Parse the text of a scenario file; throws a FireFileError naming why it was refused. */
export function parseFireScenarioFile(text: string): {
  name: string;
  inputs: FireInputs;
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
  return { name, inputs: data.inputs };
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
): void {
  const body = JSON.stringify(buildFireScenarioFile(name, inputs), null, 2);
  downloadBlob(
    new Blob([body], { type: "application/json" }),
    fileNameFor(name),
  );
}
