import { describe, expect, it } from "vitest";
import { businessWorth, sharePercent } from "./business-worth";

const b = (qty: number, cost: number, expiryDay: string | null = null) => ({ qty, cost, expiryDay });
const TODAY = "2026-12-23";

describe("where the money is", () => {
  it("counts goods at what each delivery cost, and debts, never the earnings that are not made yet", () => {
    const w = businessWorth([{ id: "sugar", price: 110, batches: [b(10, 90), b(5, 100)] }, { id: "salt", price: 20, batches: [b(3, 15)] }], 2000, TODAY);
    expect(w).toMatchObject({ stock: 1445, stockSells: 1710, owed: 2000, total: 3445, expired: 0, unknown: { items: 0, sells: 0 } });
    expect(w.rows.map((r) => [r.id, r.qty, r.cost])).toEqual([["sugar", 15, 1400], ["salt", 3, 45]]);
  });
  it("goods without a cost are named apart, not counted as free", () => {
    const w = businessWorth([{ id: "a", price: 50, batches: [b(2, 0)] }, { id: "b", price: 50, batches: [b(1, 40), b(1, 0)] }], 0, TODAY);
    expect(w).toMatchObject({ stock: 40, stockSells: 50, total: 40, unknown: { items: 2, sells: 150 } });
    expect(w.rows).toEqual([{ id: "b", qty: 2, cost: 40, sells: 100 }, { id: "a", qty: 2, cost: null, sells: 100 }]);
  });
  it("shows how much of it is past its day; the expiry day itself still counts as good", () => {
    const w = businessWorth([{ id: "a", price: 12, batches: [b(4, 10, "2026-12-22"), b(1, 10, TODAY), b(0, 10, "2020-01-01")] }], 0, TODAY);
    expect(w).toMatchObject({ stock: 50, expired: 40 });
  });
  it("parts of a sack add up to the cent", () => {
    expect(businessWorth([{ id: "a", price: 0.3, batches: [b(0.1, 0.1), b(1.005, 100)] }], 0.1, TODAY).total).toBe(100.61);
  });
  it("an empty store and an empty book are worth nothing", () => {
    expect(businessWorth([{ id: "a", price: 5, batches: [] }], 0, TODAY)).toMatchObject({ total: 0, rows: [] });
  });
  it("a small part never reads as nothing", () => {
    expect([sharePercent(1, 10_000), sharePercent(9_999, 10_000), sharePercent(10, 10), sharePercent(0, 5), sharePercent(0, 0)]).toEqual([1, 99, 100, 0, 0]);
  });
});
