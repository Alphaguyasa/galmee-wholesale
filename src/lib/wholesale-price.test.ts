import { describe, expect, it } from "vitest";
import { canSellWholesale, canSetWholesale, discountPercent, effectivePrice, parseWholesalePrice } from "./wholesale-price";

describe("effectivePrice", () => {
  const base = { retail: 120, wholesale: 100, wholesaleCustomer: true, role: "owner", staffReady: false };
  it("uses the wholesale price for a flagged customer when the item has one", () => {
    expect(effectivePrice(base)).toEqual({ price: 100, kind: "wholesale" });
    expect(effectivePrice({ ...base, role: "manager", staffReady: false })).toEqual({ price: 100, kind: "wholesale" });
  });
  it("falls back to retail: unflagged customer, no wholesale price, or staff", () => {
    expect(effectivePrice({ ...base, wholesaleCustomer: false })).toEqual({ price: 120, kind: "retail" });
    expect(effectivePrice({ ...base, wholesale: null })).toEqual({ price: 120, kind: "retail" });
    expect(effectivePrice({ ...base, role: "staff", staffReady: false })).toEqual({ price: 120, kind: "retail" });
  });
  it("staff sell at the wholesale price once the database lets them, never to an unflagged customer", () => {
    expect(effectivePrice({ ...base, role: "staff", staffReady: true })).toEqual({ price: 100, kind: "wholesale" });
    expect(effectivePrice({ ...base, role: "staff", staffReady: true, wholesaleCustomer: false })).toEqual({ price: 120, kind: "retail" });
    expect(canSellWholesale("", true) || canSetWholesale("staff")).toBe(false);
  });
  it("a wholesale price of 0 still counts as set", () => {
    expect(effectivePrice({ ...base, wholesale: 0 })).toEqual({ price: 0, kind: "wholesale" });
  });
});

describe("roles", () => {
  it("only owner and manager set or sell at wholesale", () => {
    for (const r of ["owner", "manager"]) expect(canSetWholesale(r) && canSellWholesale(r, false)).toBe(true);
    for (const r of ["staff", "", "admin"]) expect(canSetWholesale(r) || canSellWholesale(r, false)).toBe(false);
  });
});

describe("parseWholesalePrice", () => {
  it("reads plain and comma amounts, empty clears", () => {
    expect(parseWholesalePrice(" 1,250.50 ")).toEqual({ ok: true, price: 1250.5 });
    expect(parseWholesalePrice("90")).toEqual({ ok: true, price: 90 });
    expect(parseWholesalePrice("")).toEqual({ ok: true, price: null });
  });
  it("refuses negatives, letters, 3 decimals and huge numbers", () => {
    for (const bad of ["-5", "12a", "1.234", "1e5", "200000000", "."]) expect(parseWholesalePrice(bad)).toEqual({ ok: false });
  });
});

describe("discountPercent", () => {
  it("rounds the saving and ignores prices that are not cheaper", () => {
    expect(discountPercent(120, 100)).toBe(17);
    expect(discountPercent(100, 100)).toBeNull();
    expect(discountPercent(100, 110)).toBeNull();
    expect(discountPercent(100, null)).toBeNull();
    expect(discountPercent(0, 0)).toBeNull();
  });
});
