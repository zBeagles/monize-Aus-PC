import { EntityManager } from "typeorm";
import { Account } from "./entities/account.entity";
import { ScheduledTransaction } from "../scheduled-transactions/entities/scheduled-transaction.entity";
import { addDaysYMD } from "../common/date-utils";
import { ensureYMD } from "../common/recurrence";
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

/**
 * Move the linked repayment schedule's end date to match the account's saved
 * fixed-rate period, in the caller's transaction. Clearing the period removes
 * the end date. A schedule that had run past its old end date resumes when the
 * new end covers its next due date; one that is past the new end stops.
 */
export async function syncMortgageScheduleEnd(
  m: EntityManager,
  account: Account,
): Promise<void> {
  if (!account.scheduledTransactionId) return;
  const repo = m.getRepository(ScheduledTransaction);
  const schedule = await repo.findOne({
    where: { id: account.scheduledTransactionId, userId: account.userId },
  });
  if (!schedule) return;

  const count = scheduledPaymentCount(account);
  const endDate = account.termEndDate
    ? mortgageScheduleEndDate(
        count === null ? null : scheduledPaymentDate(account, count),
        account.termEndDate,
      )!
    : null;
  const nextDue = ensureYMD(schedule.nextDueDate);
  const ranOut = !!schedule.endDate && nextDue > ensureYMD(schedule.endDate);
  const pastNewEnd = endDate !== null && nextDue > endDate;

  await repo.update(schedule.id, {
    endDate: endDate as ScheduledTransaction["endDate"],
    ...(pastNewEnd ? { isActive: false } : ranOut ? { isActive: true } : {}),
  });
}
