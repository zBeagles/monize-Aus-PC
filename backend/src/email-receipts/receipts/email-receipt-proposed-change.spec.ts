import { readProposedChange } from "./email-receipt-proposed-change";

describe("readProposedChange", () => {
  it("reads the state the card will persist, and the split lines and tags from the input", () => {
    expect(
      readProposedChange(
        {
          payeeName: "Example Shop",
          categoryName: null,
          description: "ORDER | Amazon export",
          referenceNumber: "111-1",
          amount: -15,
        },
        {
          splits: [
            { categoryName: "Tools", amount: -9.38, memo: "Widget" },
            { categoryName: "Home", amount: -5.62 },
            { categoryName: "", amount: 1 },
            { categoryName: "Bad", amount: "x" },
          ],
          tagNames: ["Gift", 7],
        },
      ),
    ).toEqual({
      payeeName: "Example Shop",
      categoryName: null,
      description: "ORDER | Amazon export",
      referenceNumber: "111-1",
      splits: [
        { categoryName: "Tools", amount: -9.38, memo: "Widget" },
        { categoryName: "Home", amount: -5.62, memo: null },
      ],
      tagNames: ["Gift"],
    });
  });

  it("names no splits when the proposal splits nothing, and blank fields as null", () => {
    expect(
      readProposedChange(
        { payeeName: "  ", description: "x", referenceNumber: null },
        { splits: [] },
      ),
    ).toEqual({
      payeeName: null,
      categoryName: null,
      description: "x",
      referenceNumber: null,
      splits: null,
      tagNames: [],
    });
  });

  it("is null when there is no card preview", () => {
    expect(readProposedChange(null, {})).toBeNull();
    expect(readProposedChange("not a card", undefined)).toBeNull();
  });
});
