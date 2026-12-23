import { describe, expect, it } from "vitest";
import { keptQty } from "./net-of-returns";

describe("keptQty", () => {
  it("is the whole line when nothing came back", () => {
    expect(keptQty({ qty: 5 })).toBe(5);
    expect(keptQty({ qty: 5, wh_sale_return_lines: null })).toBe(5);
  });
  it("takes off every return of the line, down to nothing and never below", () => {
    expect(keptQty({ qty: 5, wh_sale_return_lines: [{ qty: 1 }, { qty: 2 }] })).toBe(2);
    expect(keptQty({ qty: 5, wh_sale_return_lines: [{ qty: 9 }] })).toBe(0);
  });
});
