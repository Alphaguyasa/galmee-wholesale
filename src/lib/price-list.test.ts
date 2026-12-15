import { describe, expect, it } from "vitest";
import { hasWholesale, priceListRows, type PriceListItem } from "./price-list";

const i = (name: string, price: number, onHand: number, wholesalePrice: number | null = null): PriceListItem =>
  ({ id: name, name, unit: "bag", price, wholesalePrice, onHand });

describe("price list", () => {
  const items = [i("Sugar 50kg", 4200, 10, 4000), i("oil 3L", 950, 0), i("Rice 25kg", 0, 5), i("Item 10", 10, 1), i("Item 9", 9, 1)];

  it("sorts by name the way people read it, without unpriced items", () => {
    expect(priceListRows(items, { inStockOnly: false, locale: "en" }).map((r) => r.name)).toEqual(["Item 9", "Item 10", "oil 3L", "Sugar 50kg"]);
  });

  it("can leave out what is not in stock", () => {
    expect(priceListRows(items, { inStockOnly: true, locale: "en" }).map((r) => r.name)).toEqual(["Item 9", "Item 10", "Sugar 50kg"]);
  });

  it("shows the wholesale column only when some price differs", () => {
    expect(hasWholesale([i("a", 10, 1, 10), i("b", 5, 1)])).toBe(false);
    expect(hasWholesale([i("a", 10, 1, 9)])).toBe(true);
  });
});
