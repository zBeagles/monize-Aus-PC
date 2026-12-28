import { isTransferCategory } from "../categories/category-type.util";
import { withOriginalPayee } from "../payees/payee-old-name.util";
import {
  payeeTextCandidates,
  stripIgnoredTerms,
} from "../payees/payee-ignored-terms.util";
import type { PayeesService } from "../payees/payees.service";

/** How an existing payee was found for the bank's counterparty text. */
export type PayeeFoundVia = "name" | "alias";

/** A payee the bank's counterparty text resolved to. */
export interface ResolvedPayee {
  payeeId: string | null;
  payeeName: string | null;
  defaultCategoryId: string | null;
  /** For the preview's category column; the write never reads it. */
  defaultCategoryName: string | null;
  /** How the payee was found; null for `NO_PAYEE`. */
  via: PayeeFoundVia | null;
  /** The text without the ignored words, when that is what matched or named it. */
  strippedText?: string;
}

export const NO_PAYEE: ResolvedPayee = {
  payeeId: null,
  payeeName: null,
  defaultCategoryId: null,
  defaultCategoryName: null,
  via: null,
};

/**
 * The payee an existing counterparty resolves to, the way the file import does:
 * an exact name, then an alias pattern (the `PayeesService` lookups the importer
 * shares). Null when the user has no such payee. Read-only, so the sync (which
 * creates the payee on a null) and the preview (which only reports it) ask the
 * same question, and `via` says which of the two answered.
 */
export async function findExistingPayee(
  payees: Pick<PayeesService, "findByName" | "findPayeeByAlias">,
  userId: string,
  text: string,
  ignoredTerms: readonly string[] = [],
): Promise<ResolvedPayee | null> {
  let byName: Awaited<ReturnType<PayeesService["findByName"]>> = null;
  let found: Awaited<ReturnType<PayeesService["findPayeeByAlias"]>> = null;
  let matchedText = text;
  // As the bank wrote it first, then without the ignored words.
  for (const candidate of payeeTextCandidates(text, ignoredTerms)) {
    byName = await payees.findByName(userId, candidate);
    found = byName ?? (await payees.findPayeeByAlias(userId, candidate));
    matchedText = candidate;
    if (found) break;
  }
  if (!found) return null;
  // A stored Transfer default (written by a pod of the previous release) is
  // skipped as if the payee had none: a synced row is an ordinary row, which
  // refuses a Transfer category (INV-CATEGORY-001).
  const usable =
    found.defaultCategory == null || !isTransferCategory(found.defaultCategory);
  return {
    payeeId: found.id,
    payeeName: found.name,
    defaultCategoryId: usable ? found.defaultCategoryId : null,
    defaultCategoryName: usable ? (found.defaultCategory?.name ?? null) : null,
    via: byName ? "name" : "alias",
    ...(matchedText !== text ? { strippedText: matchedText } : {}),
  };
}

/**
 * The description a synced row is stored with: the bank's own payee text is
 * added when an alias or an ignored word changed the name. Shared by the writer
 * and the preview, so rules see the same description in both.
 */
export function bankRowDescription(
  description: string | null,
  payeeText: string | null,
  found: ResolvedPayee | null,
  ignoredTerms: readonly string[],
): string | null {
  if (payeeText === null) return description;
  const name = found?.payeeName ?? stripIgnoredTerms(payeeText, ignoredTerms);
  const changed =
    found?.via === "alias" ||
    found?.strippedText !== undefined ||
    stripIgnoredTerms(payeeText, ignoredTerms) !== payeeText;
  return changed
    ? withOriginalPayee(description, payeeText, name)
    : description;
}
