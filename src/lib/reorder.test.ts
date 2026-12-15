import { describe, expect, it } from "vitest";
import { reorderCost, reorderList, type ReorderInput } from "./reorder";

const it_ = (id: string, onHand: number, reorderLevel: number, cost = 100): ReorderInput => ({ id, name: id, unit: "bag", onHand, reorderLevel, cost });

describe("reorderList", () => {
  const items = [it_("sugar", 0, 5), it_("oil", 8, 10), it_("rice", 30, 5), it_("salt", 4, 0), it_("soap", 50, 10)];
  const sold = new Map([["oil", 20], ["rice", 40], ["salt", 12], ["soap", 6]]);
  const rows = reorderList(items, sold);

  it("takes items under their level or that will not last two weeks, out of stock first, then best sellers", () => {
    expect(rows.map((r) => [r.id, r.reason])).toEqual([["sugar", "low"], ["rice", "fast"], ["oil", "low"], ["salt", "fast"]]);
  });

  it("suggests two weeks of sales or twice the level, minus the shelf", () => {
    expect(Object.fromEntries(rows.map((r) => [r.id, r.suggest]))).toEqual({ sugar: 10, rice: 10, oil: 12, salt: 8 });
  });

  it("adds up the money needed at today's cost, skipping items without a cost", () => {
    expect(reorderCost(rows)).toBe(4000);
    expect(reorderCost(reorderList([it_("x", 0, 3, 0)], new Map()))).toBe(0);
  });
});
