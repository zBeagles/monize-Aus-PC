import { windowTitleWithVersion } from "./window-title";

describe("windowTitleWithVersion", () => {
  it("appends the version after the page title", () => {
    expect(
      windowTitleWithVersion("Monize Aus - Personal Finance Manager", "1.5.1"),
    ).toBe("Monize Aus - Personal Finance Manager v1.5.1");
  });

  it("trims surrounding whitespace from the page title", () => {
    expect(windowTitleWithVersion("  Monize Aus  ", "1.5.1")).toBe(
      "Monize Aus v1.5.1",
    );
  });

  it("returns the page title alone when no version is known", () => {
    expect(windowTitleWithVersion("Monize Aus", "")).toBe("Monize Aus");
  });
});
