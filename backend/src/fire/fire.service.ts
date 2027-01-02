import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { tr } from "../i18n/translate";
import { withScopedDb } from "../common/db/scoped-db";
import { FireScenario } from "./entities/fire-scenario.entity";
import {
  CreateFireScenarioDto,
  UpdateFireScenarioDto,
} from "./dto/fire-scenario.dto";
import {
  FireAnalysisOptions,
  FireAnalysisResult,
  FireInputs,
  FireProjectionResult,
} from "./fire-types";
import { analyseFire } from "./fire-analysis";
import { projectFire } from "./fire-projection";
import { AccountsService } from "../accounts/accounts.service";
import { resolveLinkedBalances } from "./fire-linked-balances";
import { resolveHomeLoans } from "./fire-home-loans";
import { resolveUserDefaultCurrency } from "../common/default-currency.util";
import { defaultFireInputs } from "./fire-defaults";

/** How far a return mix may stray from 100% and still be accepted. */
const RETURN_MIX_TOLERANCE = 0.000001;

/**
 * Saved FIRE scenarios and the projection over them
 * (docs/specs/fire-projection.md). The projection reads the inputs it is
 * given and the stored value of any accounts they pick; it never fetches.
 */
@Injectable()
export class FireService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly accountsService: AccountsService,
  ) {}

  defaults(): FireInputs {
    return defaultFireInputs();
  }

  /** `inputs` with everything its picked accounts say filled in. */
  private async resolve(userId: string, inputs: FireInputs) {
    const resolved = await resolveLinkedBalances(
      this.accountsService,
      () => resolveUserDefaultCurrency(this.dataSource, userId),
      userId,
      inputs,
    );
    const homeLoans = await resolveHomeLoans(
      this.dataSource,
      this.accountsService,
      userId,
      inputs.homeLoanAccountIds ?? [],
      inputs.people.map((person) => person.nonSuperAccountIds ?? []),
    );
    return {
      ...resolved,
      inputs: { ...resolved.inputs, homeLoans },
      linkedHomeLoans: homeLoans,
    };
  }

  /**
   * Projects `inputs` from the current calendar year, each person's starting
   * balances being their picked accounts' current value plus what they typed.
   */
  async project(
    userId: string,
    inputs: FireInputs,
    now: Date = new Date(),
  ): Promise<FireProjectionResult> {
    assertCoherent(inputs);
    const resolved = await this.resolve(userId, inputs);
    return {
      ...projectFire(resolved.inputs, now.getFullYear()),
      linkedBalances: resolved.linkedBalances,
      linkedOtherAssets: resolved.linkedOtherAssets,
      linkedHomeLoans: resolved.linkedHomeLoans,
      currency: resolved.currency,
    };
  }

  /**
   * What-if runs of `inputs` for a household that stops full-time work in
   * `retireYear`, or in its FIRE year when null.
   */
  async analyse(
    userId: string,
    inputs: FireInputs,
    retireYear: number | null,
    options: FireAnalysisOptions,
    now: Date = new Date(),
  ): Promise<FireAnalysisResult> {
    assertCoherent(inputs);
    const resolved = await this.resolve(userId, inputs);
    const startYear = now.getFullYear();
    const { summary } = projectFire(resolved.inputs, startYear);
    const year = retireYear ?? summary.fireYear;
    if (year === null) return { analysis: null, currency: resolved.currency };
    if (year < startYear || year > summary.horizonEndYear) {
      throw new BadRequestException(
        tr(
          "errors.fire.retireYearRange",
          `Choose a year to stop work between ${startYear} and ${summary.horizonEndYear}`,
          { from: startYear, to: summary.horizonEndYear },
        ),
      );
    }
    return {
      analysis: analyseFire(resolved.inputs, startYear, year, options),
      currency: resolved.currency,
    };
  }

  async findAll(userId: string): Promise<FireScenario[]> {
    return withScopedDb(this.dataSource, (m) =>
      m.getRepository(FireScenario).find({
        where: { userId },
        order: { name: "ASC" },
      }),
    );
  }

  async findOne(userId: string, id: string): Promise<FireScenario> {
    return withScopedDb(this.dataSource, (m) =>
      this.requireOwned(m, userId, id),
    );
  }

  async create(
    userId: string,
    dto: CreateFireScenarioDto,
  ): Promise<FireScenario> {
    assertCoherent(dto.inputs);
    return withScopedDb(this.dataSource, async (m) => {
      await this.rejectDuplicateName(m, userId, dto.name, null);
      const repo = m.getRepository(FireScenario);
      return repo.save(
        repo.create({ userId, name: dto.name, inputs: dto.inputs }),
      );
    });
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateFireScenarioDto,
  ): Promise<FireScenario> {
    if (dto.inputs) assertCoherent(dto.inputs);
    return withScopedDb(this.dataSource, async (m) => {
      const scenario = await this.requireOwned(m, userId, id);
      if (dto.name !== undefined) {
        await this.rejectDuplicateName(m, userId, dto.name, id);
      }
      const changes: Partial<FireScenario> = {};
      if (dto.name !== undefined) changes.name = dto.name;
      if (dto.inputs !== undefined) changes.inputs = dto.inputs;
      if (Object.keys(changes).length > 0) {
        await m.getRepository(FireScenario).update({ id, userId }, changes);
      }
      return { ...scenario, ...changes };
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      await this.requireOwned(m, userId, id);
      await m.getRepository(FireScenario).delete({ id, userId });
    });
  }

  private async requireOwned(
    m: EntityManager,
    userId: string,
    id: string,
  ): Promise<FireScenario> {
    const scenario = await m
      .getRepository(FireScenario)
      .findOne({ where: { id, userId } });
    if (!scenario) {
      throw new NotFoundException(
        tr("errors.fire.scenarioNotFound", `FIRE scenario ${id} not found`, {
          id,
        }),
      );
    }
    return scenario;
  }

  /**
   * Refuses a name another of the owner's scenarios already has, inside the
   * write's own transaction; the unique index on (user_id, LOWER(name)) is
   * what holds against a concurrent writer.
   */
  private async rejectDuplicateName(
    m: EntityManager,
    userId: string,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const query = m
      .getRepository(FireScenario)
      .createQueryBuilder("scenario")
      .where("scenario.userId = :userId", { userId })
      .andWhere("LOWER(scenario.name) = LOWER(:name)", { name });
    if (exceptId) query.andWhere("scenario.id <> :exceptId", { exceptId });
    if (await query.getOne()) {
      throw new ConflictException(
        tr(
          "errors.fire.nameConflict",
          `A FIRE scenario named "${name}" already exists`,
          { name },
        ),
      );
    }
  }
}

/** The cross-field rules a DTO cannot express on one field. */
export function assertCoherent(inputs: FireInputs): void {
  const mix = inputs.returnMix;
  const total =
    mix.frankedDividends +
    mix.unfrankedIncome +
    mix.discountedGains +
    mix.undiscountedGains +
    mix.unrealisedGains;
  if (Math.abs(total - 1) > RETURN_MIX_TOLERANCE) {
    throw new BadRequestException(
      tr(
        "errors.fire.returnMixTotal",
        "The parts of the investment return must add up to 100%",
      ),
    );
  }
  for (const adjustment of inputs.adjustments) {
    if (
      adjustment.kind !== "EXPENSE" &&
      adjustment.person >= inputs.people.length
    ) {
      throw new BadRequestException(
        tr(
          "errors.fire.adjustmentPerson",
          "A change to income names a person who is not in this scenario",
        ),
      );
    }
    if (adjustment.toYear !== null && adjustment.toYear < adjustment.fromYear) {
      throw new BadRequestException(
        tr(
          "errors.fire.adjustmentYears",
          "A change's last year cannot be before its first year",
        ),
      );
    }
  }
}
