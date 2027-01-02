import { BadRequestException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { Account, AccountType } from "./entities/account.entity";
import { inInterestOnlyPeriod } from "./mortgage-installment.util";
import { currencyMinorUnitDecimals } from "../common/currency-minor-unit.util";
import { ensureYMD } from "../common/recurrence";
import { roundToDecimals } from "../common/round.util";
import { tr } from "../i18n/translate";

/** The parts of a schedule, stored or requested, that state its repayment. */
interface RepaymentShape {
  amount: number | string;
  splits?: ReadonlyArray<{
    transferAccountId?: string | null;
    memo?: string | null;
    amount: number | string;
  }> | null;
}

/** The bill less its extra-principal line: the regular repayment. */
function regularRepayment(
  shape: RepaymentShape,
  loanAccountId: string,
): number {
  const extra = shape.splits?.find(
    (s) =>
      s.transferAccountId === loanAccountId &&
      s.memo?.toLowerCase().includes("extra"),
  );
  return Math.abs(Number(shape.amount)) - Math.abs(Number(extra?.amount ?? 0));
}

/**
 * An Interest Only mortgage's regular repayment is the interest of each period
 * and is never typed (docs/specs/mortgage-types.md, section 5.7): refuse an
 * edit of its linked schedule that states a different one, before any write.
 * Compared at the currency's smallest unit, because a form resends the stored
 * figure rounded to it. An extra-principal line stays the user's.
 */
export async function assertInterestOnlyRepaymentUnchanged(
  m: EntityManager,
  userId: string,
  scheduled: RepaymentShape & {
    id: string;
    nextDueDate: Date | string;
    currencyCode: string;
  },
  requested: Partial<RepaymentShape>,
): Promise<void> {
  if (requested.amount === undefined && requested.splits === undefined) return;
  const loan = await m.getRepository(Account).findOne({
    where: { scheduledTransactionId: scheduled.id, userId },
  });
  if (
    !loan ||
    loan.accountType !== AccountType.MORTGAGE ||
    loan.mortgageType !== "INTEREST_ONLY" ||
    !inInterestOnlyPeriod(loan, ensureYMD(scheduled.nextDueDate))
  ) {
    return;
  }
  const places = currencyMinorUnitDecimals(scheduled.currencyCode);
  const stored = regularRepayment(scheduled, loan.id);
  const next = regularRepayment(
    {
      amount: requested.amount ?? scheduled.amount,
      splits: requested.splits ?? scheduled.splits,
    },
    loan.id,
  );
  if (roundToDecimals(stored, places) !== roundToDecimals(next, places)) {
    throw new BadRequestException(
      tr(
        "errors.scheduled.interestOnlyRepaymentLocked",
        "The repayment of an Interest Only mortgage is the interest for each period and cannot be typed in. Change the interest rate or the loan instead.",
      ),
    );
  }
}
