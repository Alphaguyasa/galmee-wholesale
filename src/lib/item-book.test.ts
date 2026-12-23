import { describe, expect, it } from "vitest";
import { describeMovement, margin, parseQty, priceChanges } from "./item-book";

describe("margin", () => {
  it("keeps one decimal, because wholesale margins are small", () => {
    expect(margin(3220, 3100)).toEqual({ earned: 120, percent: 3.9, state: "ok" });
    expect(margin(3150, 3100)).toEqual({ earned: 50, percent: 1.6, state: "thin" });
    expect(margin(3099.99, 3100)?.state).toBe("loss");
  });
  it("says nothing when the cost is unknown", () => {
    expect(margin(100, 0)).toBeNull();
  });
});

describe("describeMovement", () => {
  it("reads the reasons Take out and a corrected count write", () => {
    expect(describeMovement({ type: "in", qty: 50, reason: "receive" })).toEqual({ kind: "received", change: 50 });
    expect(describeMovement({ type: "out", qty: 3, reason: "sale" })).toEqual({ kind: "sold", change: -3 });
    expect(describeMovement({ type: "adjust", qty: -4, reason: "out:own_use" })).toEqual({ kind: "own_use", change: -4 });
    expect(describeMovement({ type: "adjust", qty: 2, reason: "count" })).toEqual({ kind: "count", change: 2 });
    expect(describeMovement({ type: "adjust", qty: -1, reason: "sold" })).toEqual({ kind: "other", change: -1 });
    expect(describeMovement({ type: "adjust", qty: -1, reason: null })).toEqual({ kind: "other", change: -1 });
  });
});

describe("parseQty", () => {
  it("reads whole and part quantities and refuses the rest", () => {
    expect(parseQty(" 7,5 ")).toBe(7.5);
    expect(parseQty("1,250")).toBe(1250);
    expect(parseQty("0")).toBe(0);
    for (const bad of ["", "-1", "two", "1.2345"]) expect(parseQty(bad)).toBeNull();
  });
});

describe("priceChanges", () => {
  it("keeps only rows where the selling price moved", () => {
    const row = (before: unknown, after: unknown) => ({ created_at: "2026-12-01T08:00:00Z", user_id: null, before, after });
    expect(priceChanges([row({ price: 10, unit: "a" }, { price: "10.00", unit: "b" }), row({ price: 10 }, { price: 12 }), row(null, { price: 1 })])).toEqual([
      { at: "2026-12-01T08:00:00Z", userId: null, from: 10, to: 12 },
    ]);
  });
});
