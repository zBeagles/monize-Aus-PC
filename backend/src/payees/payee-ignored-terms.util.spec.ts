import {
  normalizeIgnoredTerms,
  payeeTextCandidates,
  stripIgnoredTerms,
} from "./payee-ignored-terms.util";

describe("stripIgnoredTerms", () => {
  it.each([
    ["EFTPOS WOOLWORTHS", ["eftpos"], "WOOLWORTHS"],
    ["Coles - Card xx1234", ["card xx1234"], "Coles"],
    ["VISA PURCHASE   Bunnings AUS", ["visa purchase", "aus"], "Bunnings"],
    ["Post Office", ["pos"], "Post Office"],
    ["EFTPOS", ["eftpos"], "EFTPOS"],
    ["Kmart (AU) **", ["(au)"], "Kmart"],
    ["Coles  Express", [], "Coles  Express"],
  ])("%s without %j is %s", (text, terms, expected) => {
    expect(stripIgnoredTerms(text, terms)).toBe(expected);
  });

  it("removes the longer term first", () => {
    expect(stripIgnoredTerms("VISA DEBIT Aldi", ["visa", "visa debit"])).toBe(
      "Aldi",
    );
  });
});

describe("payeeTextCandidates", () => {
  it("tries the source text first, then the cleaned name", () => {
    expect(payeeTextCandidates("EFTPOS Aldi", ["eftpos"])).toEqual([
      "EFTPOS Aldi",
      "Aldi",
    ]);
    expect(payeeTextCandidates("Aldi", ["eftpos"])).toEqual(["Aldi"]);
  });
});

describe("normalizeIgnoredTerms", () => {
  it("trims, drops blanks and repeats", () => {
    expect(normalizeIgnoredTerms([" EFTPOS ", "", "eftpos", "a  b"])).toEqual([
      "EFTPOS",
      "a b",
    ]);
  });
});
