import { describe, expect, it } from "vitest";
import { movePrice, parsePercent, priceKey, readDraft } from "./price-change";

describe("parsePercent", () => {
  it("reads signs, commas and a percent sign", () => {
    expect(["5", "+3", "-2,5", "10 %"].map(parsePercent)).toEqual([5, 3, -2.5, 10]);
  });
  it("refuses nothing, words and changes nobody means", () => {
    expect(["", "0", "abc", "-80", "500", "1e2"].map(parsePercent)).toEqual([null, null, null, null, null, null]);
  });
});

describe("movePrice", () => {
  it("rounds to the step of its size", () => {
    expect(movePrice(42.3, 5)).toBe(44.5);
    expect(movePrice(640, 3)).toBe(659);
    expect(movePrice(6800, 5)).toBe(7140);
    expect(movePrice(6800, -5)).toBe(6460);
  });
  it("never loses a small change to rounding", () => {
    expect(movePrice(1000, 0.1)).toBe(1005);
    expect(movePrice(10, -1)).toBe(9.5);
  });
  it("has nothing to say about an item without a price, or a price that would be gone", () => {
    expect(movePrice(0, 5)).toBeNull();
    expect(movePrice(0.5, -50)).toBeNull();
  });
});

describe("readDraft", () => {
  const items = [
    { id: "a", name: "Oil", unit: "can", cost: 900, retail: 1000, wholesale: 950 },
    { id: "b", name: "Soap", unit: "box", cost: 0, retail: 200, wholesale: null },
  ];
  it("lists only prices that really change", () => {
    const d = readDraft(items, { [priceKey("a", "retail")]: "1,050", [priceKey("a", "wholesale")]: "950.00", [priceKey("b", "retail")]: " " });
    expect(d).toEqual({ changes: [{ id: "a", kind: "retail", shown: 1000, price: 1050 }], wrong: [], belowCost: [] });
  });
  it("points at what cannot be read and at prices under the cost", () => {
    const d = readDraft(items, { [priceKey("a", "wholesale")]: "880", [priceKey("b", "retail")]: "2x0", [priceKey("b", "wholesale")]: "100" });
    expect(d.belowCost).toEqual(["wholesale:a"]);
    expect(d.wrong).toEqual(["retail:b"]);
    expect(d.changes).toHaveLength(1);
  });
});
