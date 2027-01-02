import { BadRequestException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { Account } from "./entities/account.entity";
import { paysInterestOnly } from "./mortgage-installment.util";
import {
  identifyLoanTemplate,
  readLoanFees,
} from "../loan-installments/price-installment";
import { LoanFeeTerms } from "../loan-installments/loan-fees";
import { ScheduledTransactionSplit } from "../scheduled-transactions/entities/scheduled-transaction-split.entity";
import { currencyMinorUnitDecimals } from "../common/currency-minor-unit.util";
import { ensureYMD } from "../common/recurrence";
import { roundToDecimals, sumMoney } from "../common/round.util";
import { tr } from "../i18n/translate";

/** The parts of a schedule, stored or requested, that state its repayment. */
interface RepaymentShape {
  amount: number | string;
  splits?: ReadonlyArray<{
    transferAccountId?: string | null;
    categoryId?: string | null;
    memo?: string | null;
    amount: number | string;
  }> | null;
}

/** The principal and interest lines of a split set, summed: the regular repayment. */
function regularRepayment(
  splits: NonNullable<RepaymentShape["splits"]>,
  loan: Account,
  fees: readonly LoanFeeTerms[],
): number {
  const { principalSplit, interestSplit } = identifyLoanTemplate(
    splits as ScheduledTransactionSplit[],
    loan,
    fees,
  );
  return sumMoney(
    [principalSplit, interestSplit].map((line) =>
      Math.abs(Number(line?.amount ?? 0)),
    ),
  );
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
  // The posting's own predicate (`paysInterestOnly`) and shape: a bill it
  // would not re-derive stays editable, so no figure is left stuck.
  if (!loan || !paysInterestOnly(loan, ensureYMD(scheduled.nextDueDate))) {
    return;
  }
  const storedSplits = scheduled.splits ?? [];
  const fees = await readLoanFees(m, loan);
  if (
    !identifyLoanTemplate(
      storedSplits as ScheduledTransactionSplit[],
      loan,
      fees,
    ).managed
  ) {
    return;
  }
  const places = currencyMinorUnitDecimals(scheduled.currencyCode);
  // Without new lines the total is what is being stated; with them, only the
  // principal and interest lines are: extra and fee lines stay the user's.
  const [stored, next] = requested.splits
    ? [
        regularRepayment(storedSplits, loan, fees),
        regularRepayment(requested.splits, loan, fees),
      ]
    : [
        Math.abs(Number(scheduled.amount)),
        Math.abs(Number(requested.amount ?? scheduled.amount)),
      ];
  if (roundToDecimals(stored, places) !== roundToDecimals(next, places)) {
    throw new BadRequestException(
      tr(
        "errors.scheduled.interestOnlyRepaymentLocked",
        "The repayment of an Interest Only mortgage is the interest for each period and cannot be typed in. Change the interest rate or the loan instead.",
      ),
    );
  }
}
