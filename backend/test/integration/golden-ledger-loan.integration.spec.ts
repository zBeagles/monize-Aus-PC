import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import {
  datedOffsetBalance,
  interestBearingDebt,
} from "@/accounts/dated-offset-balance.util";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransactionsService } from "@/transactions/transactions.service";
import { accruedInterestFromLedger } from "@/loan-installments/price-installment";
import { Account } from "@/accounts/entities/account.entity";
import { roundMoney } from "@/common/round.util";
import { withScopedDb } from "@/common/db/scoped-db";
import { withUserContext } from "@/common/db/with-context";
import {
  createIntegrationModule,
  cleanTables,
} from "../helpers/integration-setup";
import {
  enterTransaction,
  loadLedger,
  readFixture,
  type LedgerFile,
  type LoadedLedger,
} from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 2 (home loan with offset accounts, daily accrual): the
 * offset on each date, the debt interest is charged on, and the interest the
 * app accrues one day at a time (INV-LOAN-013) against the answer sheet
 * worked by hand. Each installment is entered as the principal moved from
 * Offset B to the loan plus the interest paid out of Offset B, dated the day
 * it falls due, so the sheet's debt after each installment is what the ledger
 * holds.
 */

interface ExpectedLoan {
  installments: {
    date: string;
    debtBefore: number;
    offset: number;
    offsetBAfterPayment: number;
    interest: number;
    principal: number;
  }[];
  scenarios: {
    expect: {
      installments: { date: string; interest: number; principal: number }[];
    };
  }[];
  cap: { debt: number; offsetOver: number; interestForAnyDay: number };
}

describe("golden ledger, slice 2: loan offsets (integration)", () => {
  jest.setTimeout(120000);

  const ledger = readFixture<LedgerFile>("ledger-loan.json");
  const expected = readFixture<ExpectedLoan>("expected-loan.json");

  let module: TestingModule;
  let db: DataSource;
  let transactions: TransactionsService;
  let loaded: LoadedLedger;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      TransactionsModule,
    ]);
    db = module.get(DataSource);
    transactions = module.get(TransactionsService);
  });

  afterAll(async () => {
    await module.close();
  });

  beforeEach(async () => {
    await cleanTables(db, [
      "action_history",
      "transaction_splits",
      "transactions",
      "accounts",
      "monthly_account_balances",
      "users",
    ]);
    loaded = await loadLedger(db, transactions, ledger);
    for (const i of expected.installments) await postInstallment(i);
  });

  const postInstallment = async (i: {
    date: string;
    interest: number;
    principal: number;
  }) => {
    await enterTransaction(
      db,
      transactions,
      loaded,
      {
        key: `principal-${i.date}`,
        date: i.date,
        account: "offsetB",
        amount: -i.principal,
        transferTo: "loan",
        status: "CLEARED",
      },
      "AUD",
    );
    await enterTransaction(
      db,
      transactions,
      loaded,
      {
        key: `interest-${i.date}`,
        date: i.date,
        account: "offsetB",
        amount: -i.interest,
        status: "CLEARED",
      },
      "AUD",
    );
  };

  /**
   * The interest the app accrues for [from, to), from the ledger, at the
   * currency's own places: the accrual keeps four decimals and the installment
   * that posts it rounds to the cent.
   */
  const accrued = (from: string, to: string) =>
    withUserContext(loaded.userId, () =>
      withScopedDb(db, async (m) => {
        const loan = await m.getRepository(Account).findOneByOrFail({
          id: loaded.accountIds.get("loan")!,
        });
        const raw = await accruedInterestFromLedger(m, loan, [], from, to);
        return raw === undefined ? raw : roundMoney(raw, 2);
      }),
    );

  const offsetOn = (date: string) =>
    withUserContext(loaded.userId, () =>
      withScopedDb(db, (m) =>
        datedOffsetBalance(
          m,
          { id: loaded.accountIds.get("loan")!, userId: loaded.userId },
          date,
        ),
      ),
    );

  const dayBefore = (date: string) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };

  it("the offset on the day before each installment is the sheet's figure, the overdrawn account counting for nothing", async () => {
    for (const i of expected.installments) {
      expect({
        date: dayBefore(i.date),
        offset: await offsetOn(dayBefore(i.date)),
      }).toEqual({ date: dayBefore(i.date), offset: i.offset });
    }
  });

  it("an installment paid from Offset B lowers the offset from its own day", async () => {
    for (const i of expected.installments) {
      // A (30,000) plus B after the payment; C is overdrawn.
      expect({ date: i.date, offset: await offsetOn(i.date) }).toEqual({
        date: i.date,
        offset: 30000 + i.offsetBAfterPayment,
      });
    }
  });

  it("interest is charged on the debt less the offset, and never below zero", () => {
    expect(interestBearingDebt(400000, 40000)).toBe(360000);
    expect(
      interestBearingDebt(expected.cap.debt, expected.cap.offsetOver),
    ).toBe(expected.cap.interestForAnyDay);
  });

  it("the interest accrued for each installment's period is the sheet's figure", async () => {
    const periods = [
      ["2026-06-01", "2026-06-15"],
      ["2026-06-15", "2026-07-15"],
    ];
    for (const [idx, i] of expected.installments.entries()) {
      const [from, to] = periods[idx];
      expect({ date: i.date, interest: await accrued(from, to) }).toEqual({
        date: i.date,
        interest: i.interest,
      });
    }
  });

  it("a 20,000.00 deposit into Offset A on 20 June lowers the July interest", async () => {
    await enterTransaction(
      db,
      transactions,
      loaded,
      {
        key: "deposit",
        date: "2026-06-20",
        account: "offsetA",
        amount: 20000,
        status: "CLEARED",
      },
      "AUD",
    );
    const want = expected.scenarios[0].expect.installments[0];
    expect({
      date: want.date,
      interest: await accrued("2026-06-15", "2026-07-15"),
    }).toEqual({ date: want.date, interest: want.interest });
  });

  it("a 20,000.00 deposit into Offset A on 20 June raises the offset from that day", async () => {
    await enterTransaction(
      db,
      transactions,
      loaded,
      {
        key: "deposit",
        date: "2026-06-20",
        account: "offsetA",
        amount: 20000,
        status: "CLEARED",
      },
      "AUD",
    );
    expect(await offsetOn("2026-06-19")).toBe(37500);
    expect(await offsetOn("2026-06-20")).toBe(57500);
    expect(await offsetOn("2026-07-14")).toBe(57500);
  });
});
