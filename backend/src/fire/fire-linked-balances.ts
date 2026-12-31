import { BadRequestException } from "@nestjs/common";
import { tr } from "../i18n/translate";
import { roundMoney, sumMoney } from "../common/round.util";
import { AccountType } from "../accounts/entities/account.entity";
import type {
  AccountsService,
  LlmAccountRow,
} from "../accounts/accounts.service";
import { FireInputs, FireLinkedBalance } from "./fire-types";

export interface ResolvedFireInputs {
  /** The inputs with each person's balances raised by their picked accounts. */
  inputs: FireInputs;
  linkedBalances: FireLinkedBalance[];
  /** What the accounts picked as other assets add to the assets test, after loans. */
  linkedOtherAssets: number;
  currency: string;
}

/** Money the Age Pension deems, as opposed to things it only counts. */
const FINANCIAL_TYPES: ReadonlySet<AccountType> = new Set([
  AccountType.CHEQUING,
  AccountType.SAVINGS,
  AccountType.CASH,
  AccountType.INVESTMENT,
  AccountType.CRYPTO,
]);

/**
 * Adds the current value of each person's picked Monize accounts to the
 * amounts they typed (docs/specs/fire-projection.md, "Starting balances").
 * Every account is read through `getLlmAccounts`, the per-account value the
 * Accounts list shows (a brokerage at market value), converted into the
 * reporting currency. An account that cannot be valued refuses the
 * projection with its name and the repair, never a guess or a zero.
 */
export async function resolveLinkedBalances(
  accounts: Pick<AccountsService, "getLlmAccounts">,
  reportingCurrency: () => Promise<string>,
  userId: string,
  inputs: FireInputs,
): Promise<ResolvedFireInputs> {
  const picked = inputs.people.map((p) => ({
    nonSuper: p.nonSuperAccountIds ?? [],
    super: p.superAccountIds ?? [],
  }));
  const pension = inputs.agePension;
  const otherAssets = pension?.applies
    ? (pension.otherAssetAccountIds ?? [])
    : [];
  const all = [
    ...picked.flatMap((p) => [...p.nonSuper, ...p.super]),
    ...otherAssets,
  ];
  // The home and other exempt accounts are never valued: only that they are
  // not counted elsewhere as well matters.
  const exempt = pension?.applies
    ? [
        ...(pension.homeAccountId ? [pension.homeAccountId] : []),
        ...(pension.exemptAccountIds ?? []),
      ]
    : [];
  // A home loan is repaid by the plan, so it cannot also be taken off an
  // asset or be counted anywhere else.
  const named = [...all, ...exempt, ...(inputs.homeLoanAccountIds ?? [])];
  if (new Set(named).size !== named.length) {
    throw new BadRequestException(
      tr(
        "errors.fire.accountPickedTwice",
        "An account can count only once: pick it in one place only",
      ),
    );
  }

  // Nothing picked: the typed amounts are the whole balance, and reading
  // every account just to ignore it would slow each keystroke's projection.
  if (all.length === 0) {
    return {
      inputs: withAssessedAssets(inputs, 0, 0),
      linkedBalances: inputs.people.map(() => ({ nonSuper: 0, super: 0 })),
      linkedOtherAssets: 0,
      currency: await reportingCurrency(),
    };
  }

  const answer = await accounts.getLlmAccounts(userId, {
    accountIds: all,
    status: "all",
  });
  const byId = new Map(answer.accounts.map((a) => [a.id, a]));
  const currency = answer.defaultCurrency;

  const valueOf = (id: string): number => {
    const row = byId.get(id);
    if (!row) {
      throw new BadRequestException(
        tr(
          "errors.fire.accountNotFound",
          "An account picked for the FIRE planner no longer exists. Remove it from the scenario.",
        ),
      );
    }
    return valueInReportingCurrency(row, currency);
  };

  const linkedBalances = picked.map((p) => ({
    nonSuper: sumMoney(p.nonSuper.map(valueOf)),
    super: sumMoney(p.super.map(valueOf)),
  }));

  // A loan is negative, so it comes off what it was borrowed for. Money is
  // kept apart: the income test deems it, and an overdrawn account is not a
  // negative asset, nor is a loan netted against it.
  const isMoney = (id: string): boolean =>
    FINANCIAL_TYPES.has(byId.get(id)?.type as AccountType);
  const values = otherAssets.map((id) => ({ id, value: valueOf(id) }));
  const linkedProperty = sumMoney(
    values.filter((v) => !isMoney(v.id)).map((v) => v.value),
  );
  const linkedMoney = sumMoney(
    values.filter((v) => isMoney(v.id)).map((v) => Math.max(0, v.value)),
  );
  // What the picks add to the test: loans come off property and the typed
  // amount only, as far as nothing.
  const typed = pension?.otherAssets ?? 0;
  const linkedOtherAssets = sumMoney([
    Math.max(0, typed + linkedProperty),
    -typed,
    linkedMoney,
  ]);

  return {
    inputs: {
      ...withAssessedAssets(inputs, linkedProperty, linkedMoney),
      people: inputs.people.map((person, i) => ({
        ...person,
        nonSuperBalance: roundMoney(
          person.nonSuperBalance + linkedBalances[i].nonSuper,
        ),
        superBalance: roundMoney(person.superBalance + linkedBalances[i].super),
      })),
    },
    linkedBalances,
    linkedOtherAssets,
    currency,
  };
}

/** The inputs with the accounts picked for the Age Pension's tests applied. */
function withAssessedAssets(
  inputs: FireInputs,
  linked: number,
  money: number,
): FireInputs {
  const pension = inputs.agePension;
  if (!pension) return inputs;
  return {
    ...inputs,
    agePension: {
      ...pension,
      homeowner: pension.homeowner || Boolean(pension.homeAccountId),
      // Linked loans can be secured on an asset that was typed. Whatever they
      // come to, they do not reduce the plan's own investments and super.
      otherAssets: roundMoney(Math.max(0, pension.otherAssets + linked)),
      otherFinancialAssets: money,
    },
  };
}

function valueInReportingCurrency(
  row: LlmAccountRow,
  currency: string,
): number {
  if (row.balanceInDefaultCurrency !== null) {
    return row.balanceInDefaultCurrency;
  }
  if (!row.valuationComplete) {
    throw new BadRequestException(
      tr(
        "errors.fire.accountUnpriced",
        `${row.name} holds a security with no current price. Update its price on the Securities page, or remove the account from the scenario.`,
        { name: row.name },
      ),
    );
  }
  throw new BadRequestException(
    tr(
      "errors.fire.accountNoRate",
      `${row.name} is in ${row.currency} and there is no exchange rate to ${currency}. Add one on the Currencies page, or remove the account from the scenario.`,
      { name: row.name, from: row.currency, to: currency },
    ),
  );
}
