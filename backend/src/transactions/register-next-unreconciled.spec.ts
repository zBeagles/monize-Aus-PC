import { TransactionStatus } from "./entities/transaction.entity";
import {
  pickNextUnreconciled,
  RegisterStatusRow,
} from "./register-next-unreconciled";

const R = TransactionStatus.RECONCILED;
const U = TransactionStatus.UNRECONCILED;
const C = TransactionStatus.CLEARED;
const V = TransactionStatus.VOID;

const rows = (...statuses: TransactionStatus[]): RegisterStatusRow[] =>
  statuses.map((status, i) => ({ id: `t${i}`, status }));

describe("pickNextUnreconciled", () => {
  const listing = rows(R, U, R, V, C, R);

  it("starts at the top of the page on screen", () => {
    expect(pickNextUnreconciled(listing, { fromPage: 1, limit: 2 })).toEqual({
      transactionId: "t1",
      page: 1,
      wrapped: false,
    });
    expect(
      pickNextUnreconciled(listing, { fromPage: 2, limit: 2 }).transactionId,
    ).toBe("t4");
  });

  it("steps below the row last landed on, past reconciled and void rows", () => {
    expect(
      pickNextUnreconciled(listing, {
        afterTransactionId: "t1",
        fromPage: 1,
        limit: 2,
      }),
    ).toEqual({ transactionId: "t4", page: 3, wrapped: false });
  });

  it("returns to the top after the last one, and says so", () => {
    expect(
      pickNextUnreconciled(listing, {
        afterTransactionId: "t4",
        fromPage: 3,
        limit: 2,
      }),
    ).toEqual({ transactionId: "t1", page: 1, wrapped: true });
  });

  it("counts a row repeated by a join once", () => {
    const repeated = [listing[0], listing[0], ...listing.slice(1)];
    expect(
      pickNextUnreconciled(repeated, {
        afterTransactionId: "t1",
        fromPage: 1,
        limit: 2,
      }).page,
    ).toBe(3);
  });

  it("answers nothing when every row is reconciled or void", () => {
    expect(pickNextUnreconciled(rows(R, V), { fromPage: 1, limit: 2 })).toEqual(
      { transactionId: null, page: null, wrapped: false },
    );
  });
});
