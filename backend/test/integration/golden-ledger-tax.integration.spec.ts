import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { Account } from "@/accounts/entities/account.entity";
import { BuiltInReportsModule } from "@/built-in-reports/built-in-reports.module";
import { TaxRecurringReportsService } from "@/built-in-reports/tax-recurring-reports.service";
import { HouseholdMembersModule } from "@/household-members/household-members.module";
import { HouseholdMembersService } from "@/household-members/household-members.service";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransactionsService } from "@/transactions/transactions.service";
import { withUserContext } from "@/common/db/with-context";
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
 * Golden ledger, slice 8 (Tax Summary FY2026, per person): income, deductible
 * and non-deductible expenses for Everyone, Alex and Sam against the answer
 * sheet, worked by hand from the Tax Summary rules. Transfers, VOID rows, rows
 * outside the year and a Tax excluded category are left out; the joint account
 * is shared equally.
 *
 * The sheet's dividend (120.00 gross, Alex's brokerage) and its 12.00 foreign
 * tax line are investment postings that need a brokerage account and a
 * security, which a later slice of this ledger adds. They are taken off the
 * sheet's totals here, by name, so this suite checks everything else now.
 */

interface PersonSheet {
  incomeBySource: Record<string, number>;
  totalIncome: number;
  deductible: Record<string, number>;
  nonDeductible: Record<string, number>;
  totalDeductible: number;
  totalNonDeductible: number;
  totalExpenses: number;
  net: number;
}

interface TaxFile {
  financialYear: number;
  categories: {
    name: string;
    type: "income" | "expense";
    taxDeductible: boolean;
    taxExcluded: boolean;
  }[];
  accounts: { key: string; name: string; owner: string | null }[];
  transactions: {
    key: string;
    date: string;
    account: string;
    amount: number;
    category: string | null;
    status: string;
    isTransfer: boolean;
  }[];
  people: string[];
}

const INVESTMENT_INCOME = { Dividends: 120 };
const INVESTMENT_EXPENSE = { "Foreign tax withheld": 12 };

/** The sheet less the investment postings this suite does not enter yet. */
function withoutInvestmentPostings(sheet: PersonSheet): PersonSheet {
  const income = { ...sheet.incomeBySource };
  const nonDeductible = { ...sheet.nonDeductible };
  let incomeOff = 0;
  let expenseOff = 0;
  for (const [name, amount] of Object.entries(INVESTMENT_INCOME)) {
    if (income[name] !== undefined) {
      delete income[name];
      incomeOff += amount;
    }
  }
  for (const [name, amount] of Object.entries(INVESTMENT_EXPENSE)) {
    if (nonDeductible[name] !== undefined) {
      delete nonDeductible[name];
      expenseOff += amount;
    }
  }
  return {
    ...sheet,
    incomeBySource: income,
    nonDeductible,
    totalIncome: sheet.totalIncome - incomeOff,
    totalNonDeductible: sheet.totalNonDeductible - expenseOff,
    totalExpenses: sheet.totalExpenses - expenseOff,
    net: sheet.net - incomeOff + expenseOff,
  };
}

describe("golden ledger, slice 8: Tax Summary (integration)", () => {
  jest.setTimeout(120000);

  const file = readFixture<TaxFile>("ledger-tax.json");
  const expected =
    readFixture<Record<string, PersonSheet>>("expected-tax.json");

  let module: TestingModule;
  let db: DataSource;
  let transactions: TransactionsService;
  let loaded: LoadedLedger;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      BuiltInReportsModule,
      HouseholdMembersModule,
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
      "categories",
      "household_members",
      "monthly_account_balances",
      "users",
    ]);
    const brokerage = file.accounts.filter((a) => a.key !== "alexBrokerage");
    const ledger: LedgerFile = {
      name: "tax",
      asOf: "2026-06-30",
      baseCurrency: "AUD",
      people: file.people.map((p) => ({
        key: p,
        name: p[0].toUpperCase() + p.slice(1),
      })),
      accounts: brokerage.map((a) => ({
        key: a.key,
        name: a.name,
        type: "CHEQUING",
        currency: "AUD",
        opening: 0,
        openingDate: "2025-06-01",
        owner: a.owner ?? undefined,
      })),
      categories: file.categories.map((c) => ({
        key: c.name,
        name: c.name,
        type: c.type,
        taxDeductible: c.taxDeductible,
        taxExcluded: c.taxExcluded,
      })),
      transactions: file.transactions
        // A transfer is one pair: the joint leg is the other half of a12.
        .filter((t) => t.key !== "j4")
        .map((t) => ({
          key: t.key,
          date: t.date,
          account: t.account,
          amount: t.amount,
          category: t.category ?? undefined,
          status: t.status,
          ...(t.isTransfer ? { transferTo: "joint" } : {}),
        })),
    };
    loaded = await loadLedger(db, transactions, ledger, {
      beforeTransactions: async (l) => {
        const members = module.get(HouseholdMembersService);
        await withUserContext(l.userId, async () => {
          for (const person of ledger.people ?? []) {
            const view = await members.create(l.userId, {
              name: person.name,
            } as never);
            l.personIds.set(person.key, view.id);
          }
          for (const a of ledger.accounts.filter((x) => x.owner)) {
            await db.getRepository(Account).update(l.accountIds.get(a.key)!, {
              householdMemberId: l.personIds.get(a.owner!)!,
            });
          }
        });
      },
    });
  });

  const summary = (person?: string) =>
    withUserContext(loaded.userId, () =>
      module
        .get(TaxRecurringReportsService)
        .getTaxSummary(
          loaded.userId,
          file.financialYear,
          person ? loaded.personIds.get(person) : undefined,
        ),
    );

  const byName = (rows: { name: string; total: number }[]) =>
    Object.fromEntries(rows.map((r) => [r.name, Number(r.total)]));

  it.each(["everyone", "alex", "sam"])(
    "%s sees the income, deductions and expenses on the answer sheet",
    async (who) => {
      const want = withoutInvestmentPostings(expected[who]);
      const got = await summary(who === "everyone" ? undefined : who);
      expect({ who, income: byName(got.incomeBySource) }).toEqual({
        who,
        income: want.incomeBySource,
      });
      expect({ who, deductible: byName(got.deductibleExpenses) }).toEqual({
        who,
        deductible: want.deductible,
      });
      expect({
        who,
        nonDeductible: byName(got.nonDeductibleExpenses),
      }).toEqual({ who, nonDeductible: want.nonDeductible });
      expect({
        who,
        income: got.totals.income,
        expenses: got.totals.expenses,
        deductible: got.totals.deductible,
        nonDeductible: got.totals.nonDeductible,
      }).toEqual({
        who,
        income: want.totalIncome,
        expenses: want.totalExpenses,
        deductible: want.totalDeductible,
        nonDeductible: want.totalNonDeductible,
      });
    },
  );

  it("Alex and Sam add up to Everyone", async () => {
    const [all, alex, sam] = await Promise.all([
      summary(),
      summary("alex"),
      summary("sam"),
    ]);
    expect(Number(alex.totals.income) + Number(sam.totals.income)).toBe(
      Number(all.totals.income),
    );
    expect(Number(alex.totals.expenses) + Number(sam.totals.expenses)).toBe(
      Number(all.totals.expenses),
    );
  });
});
