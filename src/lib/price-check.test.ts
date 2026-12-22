import { describe, expect, it } from "vitest";
import { findPriceProblems, suggestPrice, usualMarkup, type CheckedItem } from "./price-check";

const item = (id: string, cost: number, retail: number, wholesale: number | null = null): CheckedItem => ({ id, name: id, unit: "carton", cost, retail, wholesale });
const healthy = [item("a", 100, 110, 105), item("b", 100, 110, 105), item("c", 100, 112, 106), item("d", 100, 108, 104), item("e", 100, 120, 105)];

describe("usualMarkup and suggestPrice", () => {
  it("takes the middle markup and needs five prices", () => {
    expect(usualMarkup(healthy.map((i) => ({ price: i.retail, cost: i.cost })))).toBeCloseTo(0.1);
    expect(usualMarkup([{ price: 110, cost: 100 }])).toBeNull();
  });
  it("rounds up to a price people use", () => {
    expect(suggestPrice(50, 0.1)).toBe(55);
    expect(suggestPrice(50.1, 0.1)).toBe(55.5);
    expect(suggestPrice(500.5, 0.1)).toBe(551);
    expect(suggestPrice(3121, 0.1)).toBe(3435);
    expect(suggestPrice(100, null)).toBeNull();
  });
});

describe("findPriceProblems", () => {
  it("judges both prices on their own, worst first, each with its own usual markup", () => {
    const { problems } = findPriceProblems([...healthy, item("x", 200, 201, 190), item("free", 100, 0)]);
    expect(problems.map((p) => [p.id, p.kind, p.state])).toEqual([["free", "retail", "none"], ["x", "wholesale", "loss"], ["x", "retail", "thin"]]);
    expect(problems[1].suggested).toBe(210);
    expect(problems[2].suggested).toBe(220);
  });
  it("healthy prices, unset wholesale prices and unknown costs are not listed", () => {
    expect(findPriceProblems([...healthy, item("y", 0, 50, 40)]).problems).toEqual([]);
  });
});
