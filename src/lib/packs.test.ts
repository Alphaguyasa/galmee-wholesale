import { describe, expect, it } from "vitest";
import { computeProfit } from "./earnings";
import { describeMovement } from "./item-book";
import { packError, packFor, packReturn, packsToOpen, type PackOf } from "./packs";

const pack = (over: Partial<PackOf>): PackOf => ({ id: "p", name: "Pasta carton", unit: "carton", units: 24, onHand: 5, ...over });

describe("packs", () => {
  it("opens as many whole packs as the sale is short of, and no more than there are", () => {
    expect(packsToOpen(10, 0, pack({}))).toBe(1);
    expect(packsToOpen(30, 5, pack({}))).toBe(2);
    expect(packsToOpen(24, 24, pack({}))).toBe(0);
    expect(packsToOpen(1000, 0, pack({ onHand: 2.5 }))).toBe(2);
    expect(packsToOpen(Number.NaN, 0, pack({}))).toBe(0);
  });

  it("takes the smallest pack that is in the store", () => {
    expect(packFor([pack({ id: "carton" }), pack({ id: "box", units: 6 }), pack({ id: "dozen", units: 12, onHand: 0.5 })])?.id).toBe("box");
    expect(packFor([pack({ onHand: 0 })])).toBeUndefined();
  });

  it("goes back only to the app's own sale screens", () => {
    const shop = "00000000-0000-4000-8000-000000000201";
    expect(packReturn("cash", "p")).toBe("/cash/sell");
    expect(packReturn(shop, "p")).toBe(`/customers/${shop}/sell`);
    for (const bad of [undefined, "", "//evil.example", `${shop}/../../x`, ["cash"]]) expect(packReturn(bad, "p")).toBe("/items/p");
  });

  it("says what went wrong", () => {
    expect(packError("insufficient_stock")).toBe("errorNoStock");
    expect(packError("already_sold")).toBe("errorSold");
    expect(packError("pack_circle")).toBe("errorCircle");
    expect(packError("fetch failed")).toBe("errorSave");
  });

  it("is neither a sale nor a loss in what the business earned", () => {
    const opened = [{ itemId: "carton", type: "adjust", qty: -1, reason: "opened", cost: 1000 }, { itemId: "piece", type: "adjust", qty: 24, reason: "opened", cost: 41.67 }, { itemId: "carton", type: "adjust", qty: 1, reason: "opened_back", cost: 1000 }];
    expect(describeMovement(opened[0])).toEqual({ kind: "opened", change: -1 });
    expect(describeMovement(opened[2])).toEqual({ kind: "opened", change: 1 });
    expect(computeProfit([], opened)).toMatchObject({ sold: 0, cost: 0, lost: 0, returned: 0 });
  });
});
