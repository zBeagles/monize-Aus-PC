import { instanceToPlain } from "class-transformer";
import { UserPreference } from "./user-preference.entity";

describe("UserPreference serialization", () => {
  it("leaves the settings owned by one feature out of the response", () => {
    const entity = Object.assign(new UserPreference(), {
      userId: "u1",
      capitalGainsSettings: { openingLoss: 1 },
      superCarryForward: { balances: [] },
    });
    const serialized = instanceToPlain(entity);
    expect(serialized).not.toHaveProperty("capitalGainsSettings");
    expect(serialized).not.toHaveProperty("superCarryForward");
    expect(serialized).toHaveProperty("userId", "u1");
  });
});
