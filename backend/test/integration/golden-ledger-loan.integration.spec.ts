import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import {
  datedOffsetBalance,
  interestBearingDebt,
} from "@/accounts/dated-offset-balance.util";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransactionsService } from "@/transactions/transactions.service";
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
 * Golden ledger, slice 2 (home loan with offset accounts): the part of the
 * answer sheet the app already computes, which is the money sitting in the
 * offset accounts on each date and the debt that interest is charged on.
 *
 * The interest figures themselves (828.49, 1,779.43 and the rest) assume daily
 * accrual, which the app does not do yet: it prices one installment at annual
 * rate / 12. Those figures stay in expected-loan.json as the target and are
 * not asserted here, because no function exists to ask. When daily accrual is
 * built, this suite gains its checks (task G3 in
 * docs/future-plans/golden-ledger-regression-tasks.md).
 */

interface ExpectedLoan {
  installments: {
    date: string;
    debtBefore: number;
    offset: number;
    offsetBAfterPayment: number;
  }[];
  cap: { debt: number; offsetOver: number; interestForAnyDay: number };
}

describe("golden ledger, slice 2: loan offsets (integration)", () => {
  jest.setTimeout(120000);

  const ledger = readFixture<LedgerFile>("ledger-loan.json");
  const expected = readFixture<ExpectedLoan>("expected-loan.json");
  const PAYMENT = 2500;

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
    // Each installment is paid from Offset B, dated the day it falls due.
    for (const i of expected.installments) {
      await enterTransaction(
        db,
        transactions,
        loaded,
        {
          key: `pay-${i.date}`,
          date: i.date,
          account: "offsetB",
          amount: -PAYMENT,
          status: "CLEARED",
        },
        "AUD",
      );
    }
  });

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
