import { describe, expect, it } from "vitest";
import { addisDayBounds, collectionsByStaff, readAllPages, type CollectionPayment } from "./staff-collections";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const pay = (userId: string | null, amount: number, method: string, kind: "sale" | "repay" | "other"): CollectionPayment => ({
  userId,
  amount,
  method,
  refTable: kind === "sale" ? "sales" : kind === "other" ? "bookings" : null,
  customerId: kind === "repay" ? "c1" : null,
});

describe("collectionsByStaff", () => {
  const names = new Map([
    [A, "Abebe"],
    [B, "Tigist"],
  ]);

  it("groups counter money and repayments per member, most first", () => {
    const rows = collectionsByStaff(
      [pay(A, 100, "cash", "sale"), pay(B, 500, "telebirr", "repay"), pay(A, 250.5, "cash", "repay"), pay(B, 40, "cash", "sale")],
      names,
    );
    expect(rows).toEqual([
      { userId: B, name: "Tigist", counter: 40, repaid: 500, repaymentCount: 1, cash: 40, total: 540 },
      { userId: A, name: "Abebe", counter: 100, repaid: 250.5, repaymentCount: 1, cash: 350.5, total: 350.5 },
    ]);
  });

  it("keeps payments without a recorder or with a removed member as their own rows", () => {
    const rows = collectionsByStaff([pay(null, 10, "cash", "repay"), pay(C, 20, "bank", "repay"), pay(A, 5, "cash", "sale")], names);
    expect(rows.map((r) => [r.userId, r.name, r.total])).toEqual([
      [C, null, 20],
      [null, null, 10],
      [A, "Abebe", 5],
    ]);
  });

  it("skips payments the daily cash report does not count and bad amounts", () => {
    const rows = collectionsByStaff(
      [pay(A, 70, "cash", "other"), { ...pay(A, 0, "cash", "repay"), amount: Number.NaN }, { userId: A, amount: 9, method: "cash", refTable: null, customerId: null }],
      names,
    );
    expect(rows).toEqual([]);
  });

  it("rounds sums to cents", () => {
    const rows = collectionsByStaff([pay(A, 0.1, "cash", "sale"), pay(A, 0.2, "cash", "sale")], names);
    expect(rows[0].total).toBe(0.3);
    expect(rows[0].counter).toBe(0.3);
  });
});

describe("addisDayBounds", () => {
  it("is midnight to midnight in Addis Ababa", () => {
    expect(addisDayBounds("2026-12-03")).toEqual({ from: "2026-12-02T21:00:00.000Z", to: "2026-12-03T21:00:00.000Z" });
  });
});

describe("readAllPages", () => {
  const source = (n: number) => Array.from({ length: n }, (_, i) => i);
  const pager = (rows: number[], calls: Array<[number, number]>) => async (from: number, to: number) => {
    calls.push([from, to]);
    return { data: rows.slice(from, to + 1), error: null };
  };

  it("reads every page until a short one", async () => {
    const calls: Array<[number, number]> = [];
    const res = await readAllPages(pager(source(7), calls), 3, 100);
    expect(res).toEqual({ data: source(7), error: null });
    expect(calls).toEqual([
      [0, 2],
      [3, 5],
      [6, 8],
    ]);
  });

  it("asks once more when the last page is exactly full", async () => {
    const calls: Array<[number, number]> = [];
    const res = await readAllPages(pager(source(6), calls), 3, 100);
    expect(res.data).toHaveLength(6);
    expect(calls).toHaveLength(3);
  });

  it("refuses rather than adding up part of the period", async () => {
    const res = await readAllPages(pager(source(50), []), 10, 25);
    expect(res).toEqual({ data: null, error: { message: "too_many_rows" } });
  });

  it("passes a query error through", async () => {
    const res = await readAllPages(async () => ({ data: null, error: { message: "boom" } }), 10, 25);
    expect(res).toEqual({ data: null, error: { message: "boom" } });
  });
});
