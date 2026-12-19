import { ConflictException, Injectable } from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { tr } from "../i18n/translate";
import {
  CreateHouseholdMemberDto,
  UpdateHouseholdMemberDto,
} from "./dto/household-member.dto";
import { HouseholdMember } from "./entities/household-member.entity";
import { householdMemberNotFound } from "./household-member-owned";

/** A member as the client reads it, with how many accounts they own. */
export interface HouseholdMemberView {
  id: string;
  name: string;
  sortOrder: number;
  accountCount: number;
}

/**
 * The people in the owner's household (docs/specs/household-members.md).
 * Every method takes the owner's id first and touches only that owner's rows.
 * Deleting a member un-assigns their accounts (`ON DELETE SET NULL`); no
 * ledger row changes.
 */
@Injectable()
export class HouseholdMembersService {
  constructor(private readonly dataSource: DataSource) {}

  async list(userId: string): Promise<HouseholdMemberView[]> {
    return withScopedDb(this.dataSource, (m) => this.readAll(m, userId));
  }

  async create(
    userId: string,
    dto: CreateHouseholdMemberDto,
  ): Promise<HouseholdMemberView> {
    return withScopedDb(this.dataSource, async (m) => {
      await this.assertNameFree(m, userId, dto.name, null);
      const repo = m.getRepository(HouseholdMember);
      let sortOrder = dto.sortOrder;
      if (sortOrder === undefined) {
        const row: { next: number } | undefined = (
          await m.query(
            `SELECT COALESCE(MAX(sort_order) + 1, 0)::int AS next
               FROM household_members WHERE user_id = $1`,
            [userId],
          )
        )[0];
        sortOrder = row?.next ?? 0;
      }
      const saved = await repo.save(
        repo.create({ userId, name: dto.name, sortOrder }),
      );
      return this.readOne(m, userId, saved.id);
    });
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateHouseholdMemberDto,
  ): Promise<HouseholdMemberView> {
    return withScopedDb(this.dataSource, async (m) => {
      const repo = m.getRepository(HouseholdMember);
      const row = await repo.findOne({ where: { id, userId } });
      if (!row) throw householdMemberNotFound(id);
      const changes: Partial<HouseholdMember> = {};
      if (dto.name !== undefined && dto.name !== row.name) {
        await this.assertNameFree(m, userId, dto.name, id);
        changes.name = dto.name;
      }
      if (dto.sortOrder !== undefined && dto.sortOrder !== row.sortOrder) {
        changes.sortOrder = dto.sortOrder;
      }
      if (Object.keys(changes).length > 0) {
        await repo.update({ id, userId }, changes);
      }
      return this.readOne(m, userId, id);
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await withScopedDb(this.dataSource, async (m) => {
      const result = await m
        .getRepository(HouseholdMember)
        .delete({ id, userId });
      if (!result.affected) throw householdMemberNotFound(id);
    });
  }

  /** Names are unique per owner, case-insensitively, so two rows never read alike. */
  private async assertNameFree(
    m: EntityManager,
    userId: string,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const clash: unknown[] = await m.query(
      `SELECT 1 FROM household_members
        WHERE user_id = $1 AND LOWER(name) = LOWER($2)
          AND ($3::uuid IS NULL OR id <> $3::uuid)
        LIMIT 1`,
      [userId, name, exceptId],
    );
    if (clash.length > 0) {
      throw new ConflictException(
        tr(
          "errors.householdMembers.nameConflict",
          `A person named "${name}" is already in your household`,
          { name },
        ),
      );
    }
  }

  private async readOne(
    m: EntityManager,
    userId: string,
    id: string,
  ): Promise<HouseholdMemberView> {
    const all = await this.readAll(m, userId);
    const found = all.find((r) => r.id === id);
    if (!found) throw householdMemberNotFound(id);
    return found;
  }

  private async readAll(
    m: EntityManager,
    userId: string,
  ): Promise<HouseholdMemberView[]> {
    const rows: {
      id: string;
      name: string;
      sort_order: number;
      account_count: number;
    }[] = await m.query(
      `SELECT h.id, h.name, h.sort_order,
              (SELECT COUNT(*)::int FROM accounts a
                WHERE a.user_id = $1 AND a.household_member_id = h.id) AS account_count
         FROM household_members h
        WHERE h.user_id = $1
        ORDER BY h.sort_order, h.name, h.id`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: Number(r.sort_order),
      accountCount: Number(r.account_count),
    }));
  }
}
