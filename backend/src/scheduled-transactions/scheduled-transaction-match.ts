import { daysBetweenYMD } from "../common/date-utils";
import { moneyUnits } from "../common/round.util";

/** How far the transaction's date may sit from the occurrence's due date. */
export const MATCH_WINDOW_DAYS = 10;
/** How far ahead a bill can be chosen by hand: over a year, for annual ones. */
export const MERGE_HORIZON_DAYS = 400;
/** How far the amount may differ when the payee is the same (a variable bill). */
export const MATCH_AMOUNT_TOLERANCE = 0.1;

export interface MatchSubject {
  date: string;
  amount: number;
  payeeId: string | null;
  payeeName: string | null;
}

export interface MatchCandidate {
  scheduledTransactionId: string;
  name: string;
  originalDate: string;
  dueDate: string;
  amount: number;
  currencyCode: string;
  payeeId: string | null;
  payeeName: string | null;
}

const normalise = (name: string | null) => name?.trim().toLowerCase() || null;

function samePayee(subject: MatchSubject, candidate: MatchCandidate): boolean {
  if (subject.payeeId && candidate.payeeId) {
    return subject.payeeId === candidate.payeeId;
  }
  const name = normalise(subject.payeeName);
  return name !== null && name === normalise(candidate.payeeName);
}

/**
 * Every occurrence the person may merge the transaction into by hand: any that
 * runs the same way (money in or out), nearest due date first.
 */
export function mergeOptions(
  subject: MatchSubject,
  candidates: readonly MatchCandidate[],
): MatchCandidate[] {
  const distance = (c: MatchCandidate) =>
    Math.abs(daysBetweenYMD(subject.date, c.dueDate));
  return candidates
    .filter((c) => Math.sign(c.amount) === Math.sign(subject.amount))
    .sort((a, b) => distance(a) - distance(b));
}

/**
 * The occurrence a transaction most plausibly pays, or null. It must run the
 * same way (money in or out), fall within the date window, and either be the
 * exact amount or be the same payee within the tolerance. Two different payee
 * records never match, whatever the amount.
 */
export function pickMatch(
  subject: MatchSubject,
  candidates: readonly MatchCandidate[],
  decimals: number,
): MatchCandidate | null {
  const ranked = candidates.flatMap((candidate) => {
    const days = Math.abs(daysBetweenYMD(subject.date, candidate.dueDate));
    const have = moneyUnits(subject.amount, decimals);
    const want = moneyUnits(candidate.amount, decimals);
    if (days > MATCH_WINDOW_DAYS || Math.sign(have) !== Math.sign(want)) {
      return [];
    }
    if (
      subject.payeeId &&
      candidate.payeeId &&
      subject.payeeId !== candidate.payeeId
    ) {
      return [];
    }
    const exact = have === want;
    const payee = samePayee(subject, candidate);
    const close =
      Math.abs(have - want) <= Math.abs(want) * MATCH_AMOUNT_TOLERANCE;
    if (!exact && !(payee && close)) return [];
    return [{ candidate, rank: (exact ? 2 : 0) + (payee ? 1 : 0), days }];
  });
  ranked.sort((a, b) => b.rank - a.rank || a.days - b.days);
  return ranked[0]?.candidate ?? null;
}
