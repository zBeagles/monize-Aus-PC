import {
  applyTaxMemberShare,
  taxMemberShare,
  taxRowMember,
} from "./tax-member-share";

describe("taxRowMember", () => {
  it("gives a non-investment row to its category's person, even on another's account", () => {
    expect(
      taxRowMember({
        followsAccount: false,
        accountMemberId: null,
        categoryMemberId: "sam",
      }),
    ).toBe("sam");
    expect(
      taxRowMember({
        followsAccount: false,
        accountMemberId: "alex",
        categoryMemberId: "sam",
      }),
    ).toBe("sam");
  });

  it("falls back to the account's owner when the category names no one", () => {
    expect(
      taxRowMember({
        followsAccount: false,
        accountMemberId: "alex",
        categoryMemberId: null,
      }),
    ).toBe("alex");
  });

  it("is joint when neither names anyone", () => {
    expect(
      taxRowMember({
        followsAccount: false,
        accountMemberId: null,
        categoryMemberId: undefined,
      }),
    ).toBeNull();
  });

  it("gives an investment or super row to the account's owner whatever the category", () => {
    expect(
      taxRowMember({
        followsAccount: true,
        accountMemberId: "alex",
        categoryMemberId: "sam",
      }),
    ).toBe("alex");
    expect(
      taxRowMember({
        followsAccount: true,
        accountMemberId: null,
        categoryMemberId: "sam",
      }),
    ).toBeNull();
  });
});

describe("taxMemberShare", () => {
  const scope = { memberId: "alex", memberCount: 3 };

  it("takes every row whole in everyone's view", () => {
    expect(taxMemberShare("sam", null)).toBe(1);
    expect(taxMemberShare(null, null)).toBe(1);
  });

  it("takes the member's own account whole", () => {
    expect(taxMemberShare("alex", scope)).toBe(1);
  });

  it("splits a joint or unassigned account equally", () => {
    expect(taxMemberShare(null, scope)).toBeCloseTo(1 / 3, 12);
    expect(taxMemberShare(undefined, scope)).toBeCloseTo(1 / 3, 12);
  });

  it("never divides by zero", () => {
    expect(taxMemberShare(null, { memberId: "alex", memberCount: 0 })).toBe(1);
  });

  it("takes nothing from another member's account", () => {
    expect(taxMemberShare("sam", scope)).toBe(0);
  });
});

describe("applyTaxMemberShare", () => {
  it("leaves a whole share untouched", () => {
    expect(applyTaxMemberShare(123.45678901, 1)).toBe(123.45678901);
  });

  it("rounds a part at the stored money scale", () => {
    expect(applyTaxMemberShare(100, 1 / 3)).toBe(33.33333333);
    expect(applyTaxMemberShare(-300, 0.5)).toBe(-150);
  });
});
