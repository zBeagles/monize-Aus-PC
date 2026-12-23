import * as fs from "fs";
import * as path from "path";
import { DataSource } from "typeorm";
import { Account } from "@/accounts/entities/account.entity";
import { Category } from "@/categories/entities/category.entity";
import { applyFxConversion } from "@/common/fx-entry.util";
import { Currency } from "@/currencies/entities/currency.entity";
import { UserPreference } from "@/users/entities/user-preference.entity";
import { TransactionsService } from "@/transactions/transactions.service";
import { withUserContext } from "@/common/db/with-context";
import { createTestAccount, createTestCategory } from "./test-factories";
import { createTestUserDirect } from "./integration-setup";

/**
 * Loads a golden-ledger fixture (backend/test/fixtures/golden-ledger) into the
 * database through the real services, so every balance is the one the app
 * itself writes. Accounts and categories are seeded directly (the same
 * factories every integration suite uses); each transaction and transfer goes
 * through TransactionsService, because that is what moves a balance.
 */

export const GOLDEN_FIXTURE_DIR = path.join(
  __dirname,
  "..",
  "fixtures",
  "golden-ledger",
);

export interface LedgerAccount {
  key: string;
  name: string;
  type: string;
  currency: string;
  opening: number;
  openingDate: string;
  /** The loan this account offsets, by account key. */
  offsetLoan?: string;
  /** A loan's stated annual rate, as a percentage. */
  annualRatePercent?: number;
  /** A card's foreign-currency fee, as a percentage. */
  fxFeePercent?: number;
  /** How a loan's interest accrues; the app's own values. */
  interestAccrual?: string;
  /** The household member who owns the account, by person key. */
  owner?: string;
  /** Marks an investment account as a super fund. */
  superFund?: boolean;
}

export interface LedgerCategory {
  key: string;
  name: string;
  type: "income" | "expense";
  /** The super role this category plays, where it plays one. */
  superRole?: string;
  taxDeductible?: boolean;
  taxExcluded?: boolean;
}

export interface LedgerSplit {
  category: string;
  amount: number;
}

export interface LedgerTransaction {
  key: string;
  date: string;
  account: string;
  /** Omitted for a foreign entry: the account-currency amount is worked out from it. */
  amount?: number;
  category?: string;
  transferTo?: string;
  status?: string;
  splits?: LedgerSplit[];
  /** A foreign-currency entry: the amount and currency typed, and the rate used. */
  originalAmount?: number;
  originalCurrency?: string;
  exchangeRate?: number;
}

export interface LedgerFile {
  name: string;
  asOf: string;
  baseCurrency: string;
  accounts: LedgerAccount[];
  categories?: LedgerCategory[];
  transactions?: LedgerTransaction[];
  people?: LedgerPerson[];
}

export function readFixture<T>(file: string): T {
  return JSON.parse(
    fs.readFileSync(path.join(GOLDEN_FIXTURE_DIR, file), "utf8"),
  ) as T;
}

export interface LedgerPerson {
  key: string;
  name: string;
}

export interface LoadedLedger {
  userId: string;
  accountIds: Map<string, string>;
  categoryIds: Map<string, string>;
  personIds: Map<string, string>;
  transactionIds: Map<string, string>;
}

/**
 * The account-currency amount of a foreign entry, as the app's own helper
 * works it out from the typed amount, the rate and the account's fee.
 */
function foreignAmount(tx: LedgerTransaction, feePercent?: number): number {
  return applyFxConversion(tx.originalAmount!, tx.exchangeRate!, feePercent)
    .amount;
}

/** A transaction as the service takes it, so a scenario can enter one more. */
export async function enterTransaction(
  db: DataSource,
  service: TransactionsService,
  loaded: LoadedLedger,
  tx: LedgerTransaction,
  currency: string,
  feePercent?: number,
): Promise<string> {
  const accountId = loaded.accountIds.get(tx.account)!;
  const categoryId = (key?: string) =>
    key ? loaded.categoryIds.get(key) : undefined;
  return withUserContext(loaded.userId, async () => {
    if (tx.transferTo) {
      const legs = await service.createTransfer(loaded.userId, {
        fromAccountId: accountId,
        toAccountId: loaded.accountIds.get(tx.transferTo)!,
        transactionDate: tx.date,
        amount: Math.abs(tx.amount!),
      } as never);
      return (legs as { fromTransaction: { id: string } }).fromTransaction.id;
    }
    const created = await service.create(loaded.userId, {
      accountId,
      transactionDate: tx.date,
      amount: tx.amount ?? foreignAmount(tx, feePercent),
      originalAmount: tx.originalAmount,
      originalCurrencyCode: tx.originalCurrency,
      exchangeRate: tx.exchangeRate,
      currencyCode: currency,
      categoryId: categoryId(tx.category),
      status: tx.status,
      splits: tx.splits?.map((s) => ({
        categoryId: categoryId(s.category),
        amount: s.amount,
      })),
    } as never);
    return created.id;
  });
}

export async function loadLedger(
  db: DataSource,
  service: TransactionsService,
  ledger: LedgerFile,
  hooks: {
    /** Runs once accounts and categories exist and before any transaction is entered. */
    beforeTransactions?: (loaded: LoadedLedger) => Promise<void>;
    /** Load into an existing user instead of making one, for a household built from several ledgers. */
    userId?: string;
  } = {},
): Promise<LoadedLedger> {
  const currencies = db.getRepository(Currency);
  for (const code of new Set(ledger.accounts.map((a) => a.currency))) {
    await currencies.save({
      code,
      name: code,
      symbol: code === "AUD" ? "$" : code,
      decimalPlaces: 2,
    });
  }
  const userId = hooks.userId ?? (await createTestUserDirect(db)).id;
  if (!hooks.userId) {
    await db
      .getRepository(UserPreference)
      .save({ userId, defaultCurrency: ledger.baseCurrency });
  }

  const loaded: LoadedLedger = {
    userId,
    accountIds: new Map(),
    categoryIds: new Map(),
    personIds: new Map(),
    transactionIds: new Map(),
  };
  for (const a of ledger.accounts) {
    const account = await createTestAccount(db, userId, {
      name: a.name,
      accountType: a.type,
      currencyCode: a.currency,
      openingBalance: a.opening,
      currentBalance: a.opening,
    });
    loaded.accountIds.set(a.key, account.id);
  }
  for (const a of ledger.accounts.filter((x) => x.fxFeePercent)) {
    await db
      .getRepository(Account)
      .update(loaded.accountIds.get(a.key)!, { fxFeePercent: a.fxFeePercent });
  }
  for (const a of ledger.accounts.filter((x) => x.annualRatePercent)) {
    await db.getRepository(Account).update(loaded.accountIds.get(a.key)!, {
      interestRate: a.annualRatePercent,
      interestAccrual: (a.interestAccrual === "MONTHLY"
        ? "MONTHLY"
        : "DAILY") as never,
    });
  }
  for (const a of ledger.accounts.filter((x) => x.offsetLoan)) {
    await db.getRepository(Account).update(loaded.accountIds.get(a.key)!, {
      offsetLoanAccountId: loaded.accountIds.get(a.offsetLoan!)!,
    });
  }
  for (const c of ledger.categories ?? []) {
    const category = await createTestCategory(db, userId, {
      name: c.name,
      categoryType: c.type,
      taxDeductible: c.taxDeductible,
    } as never);
    if (c.taxExcluded) {
      await db
        .getRepository(Category)
        .update(category.id, { taxExcluded: true });
    }
    loaded.categoryIds.set(c.key, category.id);
  }
  await hooks.beforeTransactions?.(loaded);
  // Fixture order is date order, so each row sees the balance the one before left.
  for (const tx of ledger.transactions ?? []) {
    const account = ledger.accounts.find((a) => a.key === tx.account)!;
    loaded.transactionIds.set(
      tx.key,
      await enterTransaction(
        db,
        service,
        loaded,
        tx,
        account.currency,
        account.fxFeePercent,
      ),
    );
  }
  return loaded;
}
