import { NotFoundException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { tr } from "../i18n/translate";
import { HouseholdMember } from "./entities/household-member.entity";

/**
 * Refuse a household member id that is not the user's own row: the foreign
 * key on `accounts.household_member_id` accepts another user's id, so
 * ownership is checked in the writing transaction, before the write. A null
 * or undefined id is nothing to check (it means joint or not assigned).
 */
export async function assertHouseholdMemberOwned(
  m: EntityManager,
  userId: string,
  id: string | null | undefined,
): Promise<void> {
  if (!id) return;
  const count = await m
    .getRepository(HouseholdMember)
    .count({ where: { id, userId } });
  if (count === 0) throw householdMemberNotFound(id);
}

export function householdMemberNotFound(id: string): NotFoundException {
  return new NotFoundException(
    tr(
      "errors.householdMembers.notFound",
      `Household member with ID ${id} not found`,
      { id },
    ),
  );
}
