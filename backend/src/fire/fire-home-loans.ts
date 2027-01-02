import { BadRequestException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { tr } from "../i18n/translate";
import { withScopedDb } from "../common/db/scoped-db";
import { todayYMD } from "../common/date-utils";
import { roundMoney, sumMoney } from "../common/round.util";
import { AccountType } from "../accounts/entities/account.entity";
import type { AccountsService } from "../accounts/accounts.service";
import { datedOffsetBalance } from "../accounts/dated-offset-balance.util";
import { effectiveAnnualRateOn } from "../accounts/effective-loan-rate.util";
import { periodsPerYearForStoredFrequency } from "../accounts/payment-frequency.util";
import { amortizationMethodFor } from "../accounts/mortgage-type.util";
import { datedAnnuityPayment } from "../loan-installments/price-installment";
import { LoanRateChange } from "../loan-rate-changes/entities/loan-rate-change.entity";
import { FireHomeLoan } from "./fire-types";

const HOME_LOAN_TYPES: ReadonlySet<AccountType> = new Set([
  AccountType.LOAN,
  AccountType.MORTGAGE,
]);

/**
 * The picked Monize home loans as they stand today: what is owed, the rate now
 * in force, the money in their offset accounts and the repayment they are set
 * up to make, all in the reporting currency
 * (docs/specs/fire-projection.md, section 4e). A loan still owing that lacks a
 * rate or a repayment refuses the projection, naming it; a paid-off one adds
 * nothing.
 */
export async function resolveHomeLoans(
  dataSource: DataSource,
  accounts: Pick<AccountsService, "getLlmAccounts" | "findByIds">,
  userId: string,
  ids: readonly string[],
  /** Each person's accounts picked as money outside super. */
  peoplePicks: readonly (readonly string[])[] = [],
): Promise<FireHomeLoan[]> {
  if (ids.length === 0) return [];
  const named = [...ids, ...peoplePicks.flat()];
  const [answer, entities] = await Promise.all([
    accounts.getLlmAccounts(userId, { accountIds: named, status: "all" }),
    accounts.findByIds(userId, named),
  ]);
  const rows = new Map(answer.accounts.map((a) => [a.id, a]));
  const byId = new Map(entities.map((a) => [a.id, a]));
  const today = todayYMD();

  return withScopedDb(dataSource, async (m) => {
    const loans: FireHomeLoan[] = [];
    for (const id of ids) {
      const account = byId.get(id);
      const row = rows.get(id);
      if (!account || !row || !HOME_LOAN_TYPES.has(account.accountType)) {
        throw new BadRequestException(
          tr(
            "errors.fire.homeLoanNotFound",
            "A home loan picked for the FIRE planner is no longer a loan or mortgage in Monize. Remove it from the scenario.",
          ),
        );
      }
      const owedOwn = -Number(row.balance ?? 0);
      if (owedOwn <= 0) continue;
      if (row.balanceInDefaultCurrency === null) {
        throw new BadRequestException(
          tr(
            "errors.fire.accountNoRate",
            `${row.name} is in ${row.currency} and there is no exchange rate to ${answer.defaultCurrency}. Add one on the Currencies page, or remove the account from the scenario.`,
            {
              name: row.name,
              from: row.currency,
              to: answer.defaultCurrency,
            },
          ),
        );
      }
      const rateRows = await m
        .getRepository(LoanRateChange)
        .find({ where: { accountId: id, userId } });
      const rate = effectiveAnnualRateOn(rateRows, today, account.interestRate);
      const periodsPerYear = periodsPerYearForStoredFrequency(
        account.paymentFrequency,
      );
      // Only a level repayment is modelled; the other methods set their own.
      if (
        account.accountType === AccountType.MORTGAGE &&
        account.mortgageType &&
        amortizationMethodFor(account.mortgageType) !== "ANNUITY"
      ) {
        throw new BadRequestException(
          tr(
            "errors.fire.homeLoanMethod",
            `${row.name} is interest-only or has a falling repayment, which the FIRE planner does not model. Remove it from the home loans.`,
            { name: row.name },
          ),
        );
      }
      // A recorded rate change states its repayment on its own row, without
      // the standing extra that the account's figure includes (INV-LOAN-009).
      const dated = datedAnnuityPayment(rateRows, today, account.paymentAmount);
      const payment = dated
        ? dated.amount +
          (dated.statesBase ? Number(account.extraPaymentAmount ?? 0) : 0)
        : 0;
      if (rate === null || periodsPerYear === null || !(payment > 0)) {
        throw new BadRequestException(
          tr(
            "errors.fire.homeLoanIncomplete",
            `${row.name} needs an interest rate, a repayment amount and how often it is paid. Add them on the account, or remove it from the home loans and type the loan in.`,
            { name: row.name },
          ),
        );
      }
      // Offset accounts share the loan's currency, so one factor converts all.
      const factor = -row.balanceInDefaultCurrency / owedOwn;
      const offset = await datedOffsetBalance(m, { id, userId }, today);
      loans.push({
        id,
        name: row.name,
        balance: roundMoney(owedOwn * factor),
        interestRate: rate / 100,
        offsetBalance: roundMoney(offset * factor),
        repayment: roundMoney(payment * factor),
        periodsPerYear,
        // Already in the reporting currency, as the plan's balances are.
        offsetInPlan: peoplePicks.map((picks) =>
          sumMoney(
            picks
              .filter((pick) => byId.get(pick)?.offsetLoanAccountId === id)
              .map((pick) =>
                Math.max(0, rows.get(pick)?.balanceInDefaultCurrency ?? 0),
              ),
          ),
        ),
      });
    }
    return loans;
  });
}
