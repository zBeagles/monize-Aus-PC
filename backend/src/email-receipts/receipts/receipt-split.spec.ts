import type { EntityManager } from "typeorm";
import { exportReading, exportReadingOf } from "../exports/export-receipt";
import { deriveExportUid } from "../import/imported-uid";
import type { EmailReceipt } from "../entities/email-receipt.entity";
import { mergeOrderParts, splitLockedReceipt } from "./receipt-split";
import * as disposal from "./receipt-disposal";

const USER = "user-1";
const ORDER = "111-222";

const item = (name: string, amount: number) => ({
  name,
  qty: 1,
  amount,
  categoryId: null,
});

function purchase(
  id: string,
  items: ReturnType<typeof item>[],
  uid = deriveExportUid("amazon", ORDER),
): EmailReceipt {
  return {
    id,
    userId: USER,
    uid,
    status: "unmatched",
    receivedAt: new Date("2026-01-05T12:00:00.000Z"),
    parsed: exportReading({
      source: "amazon",
      orderId: ORDER,
      payee: "Amazon",
      currency: "AUD",
      chargedUnits: items.reduce((sum, i) => sum + i.amount, 0),
      items,
    }),
  } as unknown as EmailReceipt;
}

describe("splitting and merging an Amazon purchase", () => {
  let writes: { sql: string; params: unknown[] }[];
  let listed: { id: string }[];
  let manager: EntityManager;

  beforeEach(() => {
    writes = [];
    listed = [];
    manager = {
      query: jest.fn(async (sql: string, params: unknown[]) => {
        if (/^\s*SELECT/.test(sql)) return listed;
        writes.push({ sql, params });
        return [{ id: "new-part" }];
      }),
    } as unknown as EntityManager;
    jest.spyOn(disposal, "receiptApplied").mockResolvedValue(false);
    jest.spyOn(disposal, "unmatchLockedReceipt").mockResolvedValue();
    jest.spyOn(disposal, "deleteLockedReceipt").mockResolvedValue();
  });

  afterEach(() => jest.restoreAllMocks());

  const parsedOf = (json: unknown) =>
    exportReadingOf(JSON.parse(json as string))!;

  it("divides the items so each part totals its own", async () => {
    const receipt = purchase("r1", [
      item("A", 10_000),
      item("B", 20_000),
      item("C", 30_000),
    ]);

    await splitLockedReceipt(manager, USER, receipt, [0, 2]);

    const kept = parsedOf(writes[0].params[2]);
    const moved = parsedOf(writes[1].params[4]);
    expect(kept.paid).toBe(20_000);
    expect(moved.paid).toBe(40_000);
    expect(moved.items.map((i) => i.name)).toEqual(["A", "C"]);
    expect(moved.orderId).toBe(ORDER);
    // The new part never takes the identity an upload would produce.
    expect(writes[1].params[2]).not.toBe(receipt.uid);
  });

  it.each([[[]], [[0, 1]], [[5]]])(
    "refuses the choice %j before writing",
    async (indexes) => {
      const receipt = purchase("r1", [item("A", 1), item("B", 2)]);
      await expect(
        splitLockedReceipt(manager, USER, receipt, indexes),
      ).rejects.toThrow();
      expect(writes).toHaveLength(0);
    },
  );

  it("refuses to split an applied purchase", async () => {
    jest.spyOn(disposal, "receiptApplied").mockResolvedValue(true);
    const receipt = purchase("r1", [item("A", 1), item("B", 2)]);
    await expect(
      splitLockedReceipt(manager, USER, receipt, [0]),
    ).rejects.toThrow();
    expect(writes).toHaveLength(0);
  });

  it("merges into the part that keeps the upload's identity", async () => {
    const parts: Record<string, EmailReceipt> = {
      other: purchase("other", [item("B", 20_000)], "99"),
      first: purchase("first", [item("A", 10_000)]),
    };
    listed = [{ id: "other" }, { id: "first" }];
    jest
      .spyOn(disposal, "lockReceipt")
      .mockImplementation(async (_m, _u, id) => parts[id]);

    await expect(mergeOrderParts(manager, USER, "other")).resolves.toBe(
      "first",
    );

    expect(disposal.deleteLockedReceipt).toHaveBeenCalledWith(
      manager,
      USER,
      parts.other,
    );
    expect(parsedOf(writes[0].params[2]).paid).toBe(30_000);
  });

  it("refuses a merge with only one unapplied part", async () => {
    listed = [{ id: "first" }];
    jest
      .spyOn(disposal, "lockReceipt")
      .mockResolvedValue(purchase("first", [item("A", 1)]));
    await expect(mergeOrderParts(manager, USER, "first")).rejects.toThrow();
    expect(writes).toHaveLength(0);
  });
});
