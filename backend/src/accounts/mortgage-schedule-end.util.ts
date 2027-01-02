import { EntityManager } from "typeorm";
import { Account } from "./entities/account.entity";
import { ScheduledTransaction } from "../scheduled-transactions/entities/scheduled-transaction.entity";
import { addDaysYMD, todayYMD } from "../common/date-utils";
import { ensureYMD } from "../common/recurrence";
import { expandOccurrenceSlots } from "../common/scheduled-occurrences";
import {
  scheduledPaymentCount,
  scheduledPaymentDate,
} from "./mortgage-installment.util";

/**
 * The end date of a mortgage's scheduled repayment
 * (docs/specs/loan-period-reversion.md): the earlier of the loan-term end and
 * the day before the fixed-rate period's `termEndDate`, so a 3-year period
 * from payment 1 covers 36 monthly payments. Undefined when neither is known.
 */
export function mortgageScheduleEndDate(
  loanTermEnd: string | null | undefined,
  termEndDate: string | null | undefined,
): string | undefined {
  const fixedEnd = termEndDate
    ? addDaysYMD(ensureYMD(termEndDate), -1)
    : undefined;
  const ends = [loanTermEnd ?? undefined, fixedEnd].filter(
    (d): d is string => !!d,
  );
  return ends.sort()[0];
}

/** The schedule row, locked: a posting and this rewrite serialize on it. */
export async function lockMortgageSchedule(
  m: EntityManager,
  account: Account,
): Promise<ScheduledTransaction | null> {
  if (!account.scheduledTransactionId) return null;
  return m.getRepository(ScheduledTransaction).findOne({
    where: { id: account.scheduledTransactionId, userId: account.userId },
    lock: { mode: "pessimistic_write" },
  });
}

/** Far enough ahead that every cadence has a slot inside it. */
const RESUME_HORIZON_DAYS = 3660;

/**
 * The first slot of `schedule`, from its cursor, on or after today, or
 * undefined when there is none. A resumed schedule starts there, so nothing is
 * posted for the stopped months. The old end date is left out on purpose.
 */
function firstSlotFromToday(
  schedule: ScheduledTransaction,
): string | undefined {
  const today = todayYMD();
  return expandOccurrenceSlots(
    {
      id: schedule.id,
      frequency: schedule.frequency,
      nextDueDate: schedule.nextDueDate,
      startDate: schedule.startDate,
      customRecurrence: schedule.customRecurrence,
    },
    [],
    { from: today, through: addDaysYMD(today, RESUME_HORIZON_DAYS) },
  )[0]?.originalDate;
}

/**
 * Move the linked repayment schedule's end date to match the account's saved
 * fixed-rate period, in the caller's transaction. Clearing the period restores
 * the loan-term end. A schedule that had run past its old end date resumes at
 * its first slot on or after today; one past the new end stops. Answers
 * whether it resumed, so the caller can reprice its template.
 */
export async function syncMortgageScheduleEnd(
  m: EntityManager,
  account: Account,
): Promise<{ resumed: boolean }> {
  const schedule = await lockMortgageSchedule(m, account);
  if (!schedule) return { resumed: false };

  const count = scheduledPaymentCount(account);
  const endDate =
    mortgageScheduleEndDate(
      count === null ? null : scheduledPaymentDate(account, count),
      account.termEndDate,
    ) ?? null;
  const cursor = ensureYMD(schedule.nextDueDate);
  const ranOut = !!schedule.endDate && cursor > ensureYMD(schedule.endDate);
  const nextDue = ranOut ? (firstSlotFromToday(schedule) ?? cursor) : cursor;
  const pastNewEnd = endDate !== null && nextDue > endDate;
  const resumed = ranOut && !pastNewEnd;

  await m.getRepository(ScheduledTransaction).update(schedule.id, {
    endDate: endDate as ScheduledTransaction["endDate"],
    ...(pastNewEnd ? { isActive: false } : {}),
    ...(resumed
      ? {
          isActive: true,
          nextDueDate:
            nextDue as unknown as ScheduledTransaction["nextDueDate"],
        }
      : {}),
  });
  return { resumed };
}
