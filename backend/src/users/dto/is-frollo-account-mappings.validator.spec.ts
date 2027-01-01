import { isFrolloAccountMappings } from "./is-frollo-account-mappings.validator";

describe("isFrolloAccountMappings", () => {
  const key = '["Bank","x1","Everyday","AUD"]';

  it("takes an account id or a skip per Frollo account", () => {
    expect(
      isFrolloAccountMappings({
        [key]: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
        '["b"]': "",
      }),
    ).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isFrolloAccountMappings([])).toBe(false);
    expect(isFrolloAccountMappings({ [key]: "nope" })).toBe(false);
    expect(isFrolloAccountMappings(JSON.parse('{"__proto__": ""}'))).toBe(
      false,
    );
    expect(isFrolloAccountMappings({ [`[${"a".repeat(500)}`]: "" })).toBe(
      false,
    );
  });
});
