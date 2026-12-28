import { EntityManager } from "typeorm";
import { UserPreference } from "../users/entities/user-preference.entity";

/** Bounds on a user's list, shared by the DTO. */
export const IGNORED_TERMS_MAX_COUNT = 100;
export const IGNORED_TERM_MAX_LENGTH = 100;

const EDGE_PUNCTUATION = /^[\s\-–—,;:|/\\*#.]+|[\s\-–—,;:|/\\*#]+$/gu;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Trimmed terms without blanks or case-insensitive repeats, in the order given.
 */
export function normalizeIgnoredTerms(terms: readonly string[]): string[] {
  const byKey = new Map<string, string>();
  for (const term of terms) {
    const trimmed = term.trim().replace(/\s+/g, " ");
    const key = trimmed.toLowerCase();
    if (trimmed && !byKey.has(key)) byKey.set(key, trimmed);
  }
  return [...byKey.values()];
}

/**
 * Remove the user's ignored terms from a payee's text: case-insensitive, whole
 * words only ("POS" leaves "Post Office" alone), longest term first. Text that
 * holds none of them, or that would be left with no letter or digit, is
 * returned unchanged.
 */
export function stripIgnoredTerms(
  text: string,
  terms: readonly string[],
): string {
  let result = text;
  for (const term of [...terms].sort((a, b) => b.length - a.length)) {
    const words = term.trim().split(/\s+/).map(escapeRegExp).join("\\s+");
    if (!words) continue;
    result = result.replace(
      new RegExp(`(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`, "giu"),
      " ",
    );
  }
  if (result === text) return text;
  const cleaned = result
    .replace(/\s+/g, " ")
    .replace(EDGE_PUNCTUATION, "")
    .trim();
  return /[\p{L}\p{N}]/u.test(cleaned) ? cleaned : text;
}

/**
 * The texts to look a payee up by, in order: as the source gave it (so an
 * existing name or alias keeps matching), then with the ignored terms removed.
 * The last one is the name a new payee is given.
 */
export function payeeTextCandidates(
  text: string,
  terms: readonly string[],
): string[] {
  const cleaned = stripIgnoredTerms(text, terms);
  return cleaned === text ? [text] : [text, cleaned];
}

export async function loadIgnoredTerms(
  m: EntityManager,
  userId: string,
): Promise<string[]> {
  const prefs = await m.getRepository(UserPreference).findOne({
    where: { userId },
    select: { userId: true, payeeIgnoredTerms: true },
  });
  return prefs?.payeeIgnoredTerms ?? [];
}
