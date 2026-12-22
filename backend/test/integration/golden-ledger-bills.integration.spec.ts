import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { ScheduledOccurrenceService } from "@/scheduled-transactions/scheduled-occurrence.service";
import { ScheduledTransactionsModule } from "@/scheduled-transactions/scheduled-transactions.module";
import { ScheduledTransactionsService } from "@/scheduled-transactions/scheduled-transactions.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransactionsService } from "@/transactions/transactions.service";
import { withUserContext } from "@/common/db/with-context";
import { sumMoney } from "@/common/round.util";
import {
  createIntegrationModule,
  cleanTables,
} from "../helpers/integration-setup";
import {
  loadLedger,
  readFixture,
  type LedgerFile,
  type LoadedLedger,
} from "../helpers/golden-ledger-loader";

/**
 * Golden ledger, slice 7 (a monthly bill with an override): which occurrences
 * fall in a window, on which date and for how much, against the answer sheet
 * worked by hand from docs/financial-semantics.md section 7. A month cadence
 * keeps the start date's day (the 31st) and clamps to the month's length; an
 * override is addressed to a slot and may move it and change its amount.
 */

interface BillFile {
  bill: {
    name: string;
    account: string;
    amount: number;
    frequency: string;
    startDate: string;
    nextDueDate: string;
  };
  override: { originalDate: string; overrideDate: string; amount: number };
  window: { from: string; to: string };
}

interface Expected {
  inWindow: { date: string; amount: number }[];
  inWindowTotal: number;
  overdueCarried: { date: string; amount: number }[];
  totalWithOverdue: number;
}

describe("golden ledger, slice 7: scheduled bill (integration)", () => {
  jest.setTimeout(120000);

  const file = readFixture<BillFile>("ledger-bills.json");
  const expected = readFixture<Expected>("expected-bills.json");

  let module: TestingModule;
  let db: DataSource;
  let transactions: TransactionsService;
  let loaded: LoadedLedger;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      ScheduledTransactionsModule,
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
      "scheduled_transaction_splits",
      "scheduled_transaction_overrides",
      "scheduled_transactions",
      "transactions",
      "accounts",
      "monthly_account_balances",
      "users",
    ]);
    const ledger: LedgerFile = {
      name: "bills",
      asOf: file.window.from,
      baseCurrency: "AUD",
      accounts: [
        {
          key: file.bill.account,
          name: "Everyday",
          type: "CHEQUING",
          currency: "AUD",
          opening: 10000,
          openingDate: "2026-01-01",
        },
      ],
    };
    loaded = await loadLedger(db, transactions, ledger);
    await withUserContext(loaded.userId, async () => {
      const scheduled = module.get(ScheduledTransactionsService);
      const rent = await scheduled.create(loaded.userId, {
        accountId: loaded.accountIds.get(file.bill.account)!,
        name: file.bill.name,
        amount: -file.bill.amount,
        currencyCode: "AUD",
        frequency: file.bill.frequency,
        startDate: file.bill.startDate,
        nextDueDate: file.bill.nextDueDate,
        isActive: true,
        autoPost: false,
      } as never);
      await scheduled.createOverride(loaded.userId, rent.id, {
        originalDate: file.override.originalDate,
        overrideDate: file.override.overrideDate,
        amount: -file.override.amount,
      } as never);
    });
  });

  const occurrences = (window: { from?: string; through: string }) =>
    withUserContext(loaded.userId, async () => {
      const rows = await module
        .get(ScheduledOccurrenceService)
        .findOccurrences(loaded.userId, window);
      return rows.map((o) => ({
        date: o.dueDate,
        slot: o.originalDate,
        amount: Math.abs(Number(o.amount)),
      }));
    });

  it("the bills due in the window are the sheet's, the moved one on its new date at its new amount", async () => {
    const got = await occurrences({
      from: file.window.from,
      through: file.window.to,
    });
    expect(got.map((o) => ({ date: o.date, amount: o.amount }))).toEqual(
      expected.inWindow,
    );
    expect(
      sumMoney(
        got.map((o) => o.amount),
        2,
      ),
    ).toBe(expected.inWindowTotal);
  });

  it("the 31st-anchored bill clamps to the month's length", async () => {
    const got = await occurrences({
      from: file.window.from,
      through: file.window.to,
    });
    expect(got.map((o) => o.slot)).toEqual([
      "2026-07-31",
      "2026-08-31",
      "2026-09-30",
    ]);
  });

  it("the overdue 30 June bill is listed with the window when nothing bounds it below", async () => {
    const got = await occurrences({ through: file.window.to });
    const overdue = got.filter((o) => o.date < file.window.from);
    expect(overdue.map((o) => ({ date: o.date, amount: o.amount }))).toEqual(
      expected.overdueCarried,
    );
    expect(
      sumMoney(
        got.map((o) => o.amount),
        2,
      ),
    ).toBe(expected.totalWithOverdue);
  });
});
