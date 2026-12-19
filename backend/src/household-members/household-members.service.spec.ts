import { ConflictException, NotFoundException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { createScopedDbMocks } from "../test-helpers/scoped-db-testing";
import { HouseholdMember } from "./entities/household-member.entity";
import { assertHouseholdMemberOwned } from "./household-member-owned";
import { HouseholdMembersService } from "./household-members.service";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);

/**
 * `HouseholdMembersService` (docs/specs/household-members.md): names are
 * unique per owner regardless of case, a new member goes after the others,
 * and every refusal runs before the write.
 */
describe("HouseholdMembersService", () => {
  const userId = "user-1";
  let members: Record<string, jest.Mock>;
  let scoped: ReturnType<typeof createScopedDbMocks>;
  let service: HouseholdMembersService;

  const listRow = {
    id: "m-1",
    name: "Alex",
    sort_order: 0,
    account_count: 2,
  };

  /** Route each raw query by what it reads. */
  const answer = (opts: { clash?: boolean; next?: number } = {}) =>
    scoped.manager.query.mockImplementation(async (sql: string) => {
      if (sql.includes("LOWER(name)")) return opts.clash ? [{ "?": 1 }] : [];
      if (sql.includes("MAX(sort_order)")) return [{ next: opts.next ?? 0 }];
      return [listRow, { ...listRow, id: "m-new", name: "Sam" }];
    });

  beforeEach(() => {
    members = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => ({ ...v, id: "m-new" })),
      findOne: jest.fn(),
      update: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      count: jest.fn().mockResolvedValue(1),
    };
    scoped = createScopedDbMocks([[HouseholdMember, members]]);
    service = new HouseholdMembersService(
      scoped.dataSource as unknown as DataSource,
    );
  });

  it("lists members in display order with their account counts", async () => {
    answer();
    const result = await service.list(userId);
    expect(result[0]).toEqual({
      id: "m-1",
      name: "Alex",
      sortOrder: 0,
      accountCount: 2,
    });
    const [sql, params] = scoped.manager.query.mock.calls[0];
    expect(sql).toContain("ORDER BY h.sort_order, h.name");
    expect(params).toEqual([userId]);
  });

  it("puts a new member after the existing ones", async () => {
    answer({ next: 3 });
    const result = await service.create(userId, { name: "Sam" });
    expect(members.save).toHaveBeenCalledWith({
      userId,
      name: "Sam",
      sortOrder: 3,
    });
    expect(result.id).toBe("m-new");
  });

  it("refuses a name another member has, ignoring case, before writing", async () => {
    answer({ clash: true });
    await expect(service.create(userId, { name: "alex" })).rejects.toThrow(
      ConflictException,
    );
    expect(members.save).not.toHaveBeenCalled();
  });

  it("renames only when the name differs, and checks the new one", async () => {
    answer();
    members.findOne.mockResolvedValue({
      id: "m-1",
      userId,
      name: "Alex",
      sortOrder: 0,
    });
    await service.update(userId, "m-1", { name: "Alex", sortOrder: 0 });
    expect(members.update).not.toHaveBeenCalled();
    await service.update(userId, "m-1", { name: "Alexis" });
    expect(members.update).toHaveBeenCalledWith(
      { id: "m-1", userId },
      { name: "Alexis" },
    );
    const clashCheck = scoped.manager.query.mock.calls.find(([sql]) =>
      String(sql).includes("LOWER(name)"),
    );
    expect(clashCheck?.[1]).toEqual([userId, "Alexis", "m-1"]);
  });

  it("refuses to update or remove another owner's member", async () => {
    members.findOne.mockResolvedValue(null);
    members.delete.mockResolvedValue({ affected: 0 });
    await expect(
      service.update(userId, "m-x", { name: "Sam" }),
    ).rejects.toThrow(NotFoundException);
    await expect(service.remove(userId, "m-x")).rejects.toThrow(
      NotFoundException,
    );
    expect(members.delete).toHaveBeenCalledWith({ id: "m-x", userId });
  });

  it("assertHouseholdMemberOwned refuses a member the user does not own", async () => {
    members.count.mockResolvedValue(0);
    await expect(
      assertHouseholdMemberOwned(
        scoped.manager as never,
        userId,
        "someone-else",
      ),
    ).rejects.toThrow(NotFoundException);
    expect(members.count).toHaveBeenCalledWith({
      where: { id: "someone-else", userId },
    });
    await expect(
      assertHouseholdMemberOwned(scoped.manager as never, userId, null),
    ).resolves.toBeUndefined();
  });
});
