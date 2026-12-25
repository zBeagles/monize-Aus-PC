import { Injectable } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { todayYMD } from "../common/date-utils";
import { withScopedDb } from "../common/db/scoped-db";
import { assertHouseholdMemberOwned } from "../household-members/household-member-owned";
import { carryForward, CarryForwardResult } from "./carry-forward";
import {
  concessionalCapFor,
  FIRST_CARRY_YEAR,
  FIRST_UNUSED_YEAR,
} from "./super-law";
import {
  SuperannuationService,
  SuperContributionHistory,
} from "./superannuation.service";
import {
  superannuationYear,
  superannuationYearOf,
} from "./superannuation-year";

export const CARRY_INPUT_KINDS = ["balance", "contributions"] as const;
export type CarryInputKind = (typeof CARRY_INPUT_KINDS)[number];

/** A figure the owner typed. Ids are values: a restore rewrites values only. */
interface CarryInput {
  memberId: string | null;
  financialYear: number;
  amount: number;
}

/** `user_preferences.super_carry_forward`. */
interface CarryInputs {
  balances: CarryInput[];
  contributions: CarryInput[];
}

export interface SuperCarryPerson extends CarryForwardResult {
  householdMemberId: string | null;
  cap: number;
  /** Total super balance typed for the 30 June before the year. */
  balance: number | null;
  /** The year's recorded contributions; `null` when the records cannot say. */
  contributed: number | null;
}

export interface SuperCarryForwardResponse {
  financialYear: number;
  currencyCode: string;
  /** False before the first year an unused amount could be used. */
  applies: boolean;
  people: SuperCarryPerson[];
}

function inputsFrom(stored: unknown): CarryInputs {
  const value = (stored ?? {}) as Partial<CarryInputs>;
  return {
    balances: value.balances ?? [],
    contributions: value.contributions ?? [],
  };
}

const found = (
  list: readonly CarryInput[],
  memberId: string | null,
  financialYear: number,
): number | null =>
  list.find((i) => i.memberId === memberId && i.financialYear === financialYear)
    ?.amount ?? null;

/**
 * Unused concessional cap, per person
 * (docs/specs/super-carry-forward-and-division-293.md). Owner-only.
 */
@Injectable()
export class SuperCarryForwardService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly superannuation: SuperannuationService,
  ) {}

  async getYear(
    userId: string,
    financialYear?: number,
    /** Ignore the selected year's rows dated after this. */
    through?: string,
  ): Promise<SuperCarryForwardResponse> {
    const current = superannuationYearOf(todayYMD());
    const year = financialYear ?? current;
    const { history, inputs } = await withScopedDb(
      this.dataSource,
      async (m) => ({
        history: await this.superannuation.contributionHistory(
          m,
          userId,
          superannuationYear(Math.min(year, FIRST_UNUSED_YEAR)).startDate,
          through && through < superannuationYear(year).endDate
            ? through
            : superannuationYear(year).endDate,
        ),
        inputs: await this.readInputs(m, userId),
      }),
    );
    return {
      financialYear: year,
      currencyCode: history.currencyCode,
      applies: year >= FIRST_CARRY_YEAR,
      people: history.people.map((person) =>
        this.personYear(person, history, inputs, year, current),
      ),
    };
  }

  private personYear(
    person: SuperContributionHistory["people"][number],
    history: SuperContributionHistory,
    inputs: CarryInputs,
    year: number,
    current: number,
  ): SuperCarryPerson {
    const member = person.householdMemberId;
    const capOf = (fy: number) =>
      concessionalCapFor(fy, current, history.settingsCap);
    // Records that begin part way through a year cannot say what it held.
    const recorded = (fy: number): number | null => {
      const amount = person.byYear.get(fy);
      const covered =
        person.firstDate !== null &&
        person.firstDate <= superannuationYear(fy).startDate;
      // A year still running may yet use what it has left.
      return covered && fy < current && typeof amount === "number" && amount > 0
        ? amount
        : null;
    };
    const earlier = Array.from(
      { length: Math.max(0, year - FIRST_UNUSED_YEAR) },
      (_, i) => FIRST_UNUSED_YEAR + i,
    ).map((fy) => ({
      financialYear: fy,
      cap: capOf(fy),
      concessional: recorded(fy),
      stated: found(inputs.contributions, member, fy),
      balance: found(inputs.balances, member, fy),
    }));
    const balance = found(inputs.balances, member, year);
    const amount = person.byYear.get(year);
    return {
      householdMemberId: member,
      cap: capOf(year),
      balance,
      contributed: typeof amount === "number" && amount > 0 ? amount : null,
      ...carryForward(year, earlier, capOf(year), balance),
    };
  }

  /** State, or clear, one typed figure. */
  async setInput(
    userId: string,
    kind: CarryInputKind,
    financialYear: number,
    amount: number | null,
    memberId: string | null,
  ): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      if (memberId) await assertHouseholdMemberOwned(m, userId, memberId);
      await m.query(
        `INSERT INTO user_preferences (user_id) VALUES ($1)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId],
      );
      const inputs = await this.readInputs(m, userId, "FOR UPDATE");
      const list = kind === "balance" ? "balances" : "contributions";
      const others = inputs[list].filter(
        (i) => i.memberId !== memberId || i.financialYear !== financialYear,
      );
      await m.query(
        `UPDATE user_preferences SET super_carry_forward = $2::jsonb
          WHERE user_id = $1`,
        [
          userId,
          JSON.stringify({
            ...inputs,
            [list]:
              amount === null
                ? others
                : [...others, { memberId, financialYear, amount }],
          }),
        ],
      );
    });
  }

  private async readInputs(
    m: EntityManager,
    userId: string,
    lock: "" | "FOR UPDATE" = "",
  ): Promise<CarryInputs> {
    const rows: Array<{ super_carry_forward: unknown }> = await m.query(
      `SELECT super_carry_forward FROM user_preferences
        WHERE user_id = $1 ${lock}`,
      [userId],
    );
    return inputsFrom(rows[0]?.super_carry_forward);
  }
}
