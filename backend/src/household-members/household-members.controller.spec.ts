import { HouseholdMembersController } from "./household-members.controller";
import { HouseholdMembersService } from "./household-members.service";

describe("HouseholdMembersController", () => {
  const service = {
    list: jest.fn().mockResolvedValue([]),
    create: jest.fn().mockResolvedValue({}),
    update: jest.fn().mockResolvedValue({}),
    remove: jest.fn().mockResolvedValue(undefined),
  };
  const controller = new HouseholdMembersController(
    service as unknown as HouseholdMembersService,
  );
  const req = { user: { id: "user-1" } };

  it("passes the JWT's user to every route", async () => {
    await controller.list(req);
    await controller.create(req, { name: "Sam" });
    await controller.update(req, "m-1", { sortOrder: 1 });
    await controller.remove(req, "m-1");
    expect(service.list).toHaveBeenCalledWith("user-1");
    expect(service.create).toHaveBeenCalledWith("user-1", { name: "Sam" });
    expect(service.update).toHaveBeenCalledWith("user-1", "m-1", {
      sortOrder: 1,
    });
    expect(service.remove).toHaveBeenCalledWith("user-1", "m-1");
  });
});
