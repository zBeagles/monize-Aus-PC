import { EntityManager } from "typeorm";
import { hideCategory, setCategoriesHidden } from "./hidden-category";

describe("hideCategory", () => {
  it("returns the ids it hid, so an undo restores only those", async () => {
    const query = jest.fn().mockResolvedValue([{ id: "a" }, { id: "b" }]);

    await expect(
      hideCategory({ query } as unknown as EntityManager, "user-1", "a"),
    ).resolves.toEqual(["a", "b"]);
  });

  it("sets the flag on exactly the given rows of the user", async () => {
    const query = jest.fn().mockResolvedValue([]);

    await setCategoriesHidden(
      { query } as unknown as EntityManager,
      "user-1",
      ["a"],
      false,
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("user_id = $2"),
      [["a"], "user-1", false],
    );
  });
});
