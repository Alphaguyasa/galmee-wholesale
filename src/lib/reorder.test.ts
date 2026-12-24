import { describe, expect, it } from "vitest";
import { foldPacks, reorderCost, reorderList, type ReorderInput } from "./reorder";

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

describe("foldPacks", () => {
  const item = (id: string, onHand: number, over = {}) => ({ id, name: id, unit: "x", onHand, reorderLevel: 0, cost: 0, ...over });
  it("counts pieces as part of their carton, step by step", () => {
    const { items, sold } = foldPacks(
      [item("piece", 12), item("box", 2), item("carton", 1), item("sugar", 5)],
      new Map([["piece", 60], ["box", 4], ["carton", 3], ["sugar", 1]]),
      [{ pack: "carton", unit: "box", units: 4 }, { pack: "box", unit: "piece", units: 6 }],
    );
    expect(items.map((i) => [i.id, i.onHand])).toEqual([["carton", 2], ["sugar", 5]]);
    expect(sold.get("carton")).toBe(6.5);
    expect(reorderList(items, sold).map((r) => [r.id, r.suggest])).toEqual([["carton", 5]]);
  });
  it("leaves everything as it is without packs, and ends on a circle or a hidden carton", () => {
    const list = [item("a", 1), item("b", 2)];
    expect(foldPacks(list, new Map(), []).items).toEqual(list);
    expect(foldPacks(list, new Map(), [{ pack: "a", unit: "b", units: 2 }, { pack: "b", unit: "a", units: 2 }]).items).toEqual(list);
    expect(foldPacks(list, new Map(), [{ pack: "gone", unit: "b", units: 2 }]).items).toEqual(list);
  });
});
