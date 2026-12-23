import { describe, expect, it } from "vitest";
import { holidayCost, holidayList } from "./holiday-list";

const item = (id: string, onHand: number, cost: number) => ({ id, name: id, unit: "sack", onHand, cost });
const items = [item("oil", 5, 4000), item("sugar", 200, 90), item("flour", -3, 2500), item("salt", 1, 0), item("soap", 50, 10)];
const sold = new Map([["oil", 20], ["sugar", 80], ["flour", 10.2], ["salt", 4]]);

describe("the list for a feast", () => {
  it("puts what is short first, the most money first, and leaves out what did not sell then", () => {
    expect(holidayList(items, sold).map((r) => [r.id, r.sold, r.missing])).toEqual([["oil", 20, 15], ["flour", 10.2, 11], ["salt", 4, 3], ["sugar", 80, 0]]);
  });
  it("adds up what the missing goods cost and says which have no cost", () => {
    expect(holidayCost(holidayList(items, sold))).toEqual({ total: 15 * 4000 + 11 * 2500, withoutCost: 1 });
    expect(holidayCost([])).toEqual({ total: 0, withoutCost: 0 });
  });
});
