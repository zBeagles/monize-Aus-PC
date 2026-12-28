import { withOriginalPayee } from "./payee-old-name.util";

describe("withOriginalPayee", () => {
  it("fills an empty description and appends to an existing one", () => {
    expect(withOriginalPayee(null, "LIDL 042", "Lidl")).toBe("LIDL 042");
    expect(withOriginalPayee("food", "LIDL 042", "Lidl")).toBe(
      "food; LIDL 042",
    );
  });

  it("changes nothing when the name is already there or did not change", () => {
    expect(withOriginalPayee("at lidl 042", "LIDL 042", "Lidl")).toBe(
      "at lidl 042",
    );
    expect(withOriginalPayee(null, "LIDL", "Lidl")).toBeNull();
  });

  it("never cuts existing text to make room", () => {
    const full = "x".repeat(750);
    expect(withOriginalPayee(full, "LIDL 042", "Lidl")).toBe(full);
  });
});
