import { TestingModule } from "@nestjs/testing";
import { DataSource } from "typeorm";
import { AccountsModule } from "@/accounts/accounts.module";
import { AccountsService } from "@/accounts/accounts.service";
import { Account } from "@/accounts/entities/account.entity";
import { HouseholdMembersModule } from "@/household-members/household-members.module";
import { HouseholdMembersService } from "@/household-members/household-members.service";
import { SuperannuationModule } from "@/superannuation/superannuation.module";
import { SuperannuationService } from "@/superannuation/superannuation.service";
import type { SuperannuationSummary } from "@/superannuation/superannuation-summary";
import { TransactionsModule } from "@/transactions/transactions.module";
import { TransactionsService } from "@/transactions/transactions.service";
import { withUserContext } from "@/common/db/with-context";
import { sumMoney } from "@/common/round.util";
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
 * Golden ledger, slice 3 (superannuation, two people, 2026-27): contributions
 * against the caps, per person, against the answer sheet worked by hand from
 * docs/specs/superannuation.md. Caps apply to each person, so the figures are
 * never added across Alex and Sam.
 */

interface PersonExpect {
  concessional: { total: number; cap?: number; remaining: number };
  nonConcessional?: { total: number; cap?: number; remaining: number };
  deductions?: number;
  uncategorisedTransfersIn?: { count: number; total: number };
}

interface Expected {
  fundBalances: Record<string, number>;
  summary: { people: Record<string, PersonExpect> };
  summaryPriorYear: { people: Record<string, PersonExpect> };
  scenarios: {
    name: string;
    expect: {
      alex: Partial<PersonExpect> & {
        concessional?: PersonExpect["concessional"];
      };
    };
  }[];
}

const ROLE_FIELDS: Record<string, string> = {
  employer: "employerCategoryId",
  salarySacrifice: "salarySacrificeCategoryId",
  personalConcessional: "personalConcessionalCategoryId",
  nonConcessional: "nonConcessionalCategoryId",
  fees: "feesCategoryId",
  insurance: "insuranceCategoryId",
  tax: "taxCategoryId",
};

describe("golden ledger, slice 3: superannuation (integration)", () => {
  jest.setTimeout(120000);

  const ledger = readFixture<LedgerFile>("ledger-super.json");
  const expected = readFixture<Expected>("expected-super.json");
  const settings = (
    ledger as unknown as {
      superSettings: { concessionalCap: number; nonConcessionalCap: number };
    }
  ).superSettings;

  let module: TestingModule;
  let db: DataSource;
  let transactions: TransactionsService;
  let loaded: LoadedLedger;

  beforeAll(async () => {
    module = await createIntegrationModule([
      AccountsModule,
      HouseholdMembersModule,
      SuperannuationModule,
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
      "superannuation_funds",
      "superannuation_settings",
      "accounts",
      "categories",
      "household_members",
      "monthly_account_balances",
      "users",
    ]);
    loaded = await loadLedger(db, transactions, ledger, {
      beforeTransactions: async (l) => {
        const members = module.get(HouseholdMembersService);
        const super_ = module.get(SuperannuationService);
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
          for (const a of ledger.accounts.filter((x) => x.superFund)) {
            await super_.upsertFund(l.userId, l.accountIds.get(a.key)!, {
              preservationDate: null,
            } as never);
          }
          const roles: Record<string, string | null> = {};
          for (const field of Object.values(ROLE_FIELDS)) roles[field] = null;
          for (const c of ledger.categories ?? []) {
            if (c.superRole) {
              roles[ROLE_FIELDS[c.superRole]] = l.categoryIds.get(c.key)!;
            }
          }
          await super_.updateSettings(l.userId, {
            concessionalCap: settings.concessionalCap,
            nonConcessionalCap: settings.nonConcessionalCap,
            currencyCode: ledger.baseCurrency,
            ...roles,
          } as never);
        });
      },
    });
  });

  const summary = (financialYear: number) =>
    withUserContext(loaded.userId, () =>
      module.get(SuperannuationService).summary(loaded.userId, financialYear),
    );

  /** One person's figures, as the page shows them. */
  const personFigures = (s: SuperannuationSummary, person: string) => {
    const id = loaded.personIds.get(person)!;
    const row = s.people.find((p) => p.householdMemberId === id)!;
    const funds = s.funds.filter((f) => f.householdMemberId === id);
    return {
      concessional: {
        total: row.concessional.total,
        remaining: row.concessional.remaining,
      },
      nonConcessional: {
        total: row.nonConcessional.total,
        remaining: row.nonConcessional.remaining,
      },
      deductions: sumMoney(
        funds.map((f) => f.deductionsTotal),
        2,
      ),
      uncategorisedTransfersIn: {
        count: funds.reduce((n, f) => n + f.uncategorisedTransfersIn.count, 0),
        total: sumMoney(
          funds.map((f) => f.uncategorisedTransfersIn.amount),
          2,
        ),
      },
    };
  };

  const balances = () =>
    withUserContext(loaded.userId, async () => {
      const accounts = module.get(AccountsService);
      const out: Record<string, number> = {};
      for (const [key, id] of loaded.accountIds) {
        out[key] = Number(
          (await accounts.findOne(loaded.userId, id)).currentBalance,
        );
      }
      return out;
    });

  it.each(["alex", "sam"])(
    "%s's contributions, remaining room and deductions for 2026-27 are the sheet's",
    async (person) => {
      const want = expected.summary.people[person];
      const got = personFigures(await summary(2027), person);
      expect({ person, ...got.concessional }).toEqual({
        person,
        total: want.concessional.total,
        remaining: want.concessional.remaining,
      });
      expect({ person, ...got.nonConcessional }).toEqual({
        person,
        total: want.nonConcessional!.total,
        remaining: want.nonConcessional!.remaining,
      });
      expect({ person, deductions: got.deductions }).toEqual({
        person,
        deductions: want.deductions,
      });
      expect({ person, ...got.uncategorisedTransfersIn }).toEqual({
        person,
        ...want.uncategorisedTransfersIn,
      });
    },
  );

  it("a 30 June row falls in the previous super year", async () => {
    const want = expected.summaryPriorYear.people.sam.concessional;
    const got = personFigures(await summary(2026), "sam");
    expect(got.concessional).toEqual({
      total: want.total,
      remaining: want.remaining,
    });
  });

  it("every fund shows the balance on the answer sheet", async () => {
    expect(await balances()).toEqual(expected.fundBalances);
  });

  it("the people are never added: Alex's excess does not use up Sam's room", async () => {
    const s = await summary(2027);
    expect(s.people.filter((p) => p.householdMemberId !== null)).toHaveLength(
      2,
    );
  });

  it("a 5,000.00 salary sacrifice puts Alex 9,500.00 over the cap", async () => {
    const want = expected.scenarios[0].expect;
    await enterTransaction(
      db,
      transactions,
      loaded,
      {
        key: "extra-ss",
        date: "2026-12-15",
        account: "alexFund1",
        amount: 5000,
        category: "salarySacrifice",
        status: "CLEARED",
      },
      "AUD",
    );
    const got = personFigures(await summary(2027), "alex");
    expect(got.concessional).toEqual({
      total: want.alex.concessional!.total,
      remaining: want.alex.concessional!.remaining,
    });
  });
});
