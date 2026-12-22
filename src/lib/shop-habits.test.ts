import { describe, expect, it } from "vitest";
import { quietShops, sameAgain, shopHabits, type HabitSale } from "./shop-habits";

const sale = (day: string, ...lines: [string, number, number][]): HabitSale => ({ at: `${day}T08:00:00Z`, lines: lines.map(([itemId, qty, price]) => ({ itemId, qty, price })) });
const sales = [
  sale("2026-10-10", ["sugar", 2, 100], ["soap", 5, 10]),
  sale("2026-10-20", ["sugar", 3, 100], ["soap", 5, 10]),
  sale("2026-10-30", ["sugar", 2, 100], ["soap", 4, 10]),
  sale("2026-12-10", ["sugar", 2, 110], ["oil", 1, 50]),
  sale("2026-12-20", ["sugar", 1, 110]),
  sale("2026-12-20", ["sugar", 1, 110]),
];

describe("shopHabits", () => {
  const h = shopHabits(sales, "2026-12-22");
  it("counts buying days, not receipts", () => {
    expect([h.buys, h.lastDay, h.daysSince, h.every]).toEqual([5, "2026-12-20", 2, 10]);
  });
  it("puts the item worth the most first, with the usual quantity of one day", () => {
    expect(h.items.map((i) => i.itemId)).toEqual(["sugar", "soap", "oil"]);
    expect(h.items[0]).toMatchObject({ times: 5, qty: 11, value: 1140, usualQty: 2, daysSince: 2 });
    expect(h.value).toBe(1330);
  });
  it("names what the shop used to take and has left out since", () => {
    expect(h.stopped.map((i) => i.itemId)).toEqual(["soap"]);
  });
  it("does not call an item stopped when the shop itself has not come back", () => {
    expect(shopHabits(sales.slice(0, 3), "2026-12-22").stopped).toEqual([]);
  });
  it("says nothing about how often from two visits, and is empty without sales", () => {
    expect(shopHabits(sales.slice(0, 2), "2026-12-22").every).toBeNull();
    expect(shopHabits([], "2026-12-22")).toEqual({ buys: 0, value: 0, lastDay: null, daysSince: null, every: null, items: [], stopped: [] });
  });
});

describe("sameAgain", () => {
  it("adds up repeated lines and leaves out what is not in stock", () => {
    const last = [{ itemId: "a", qty: 1.5 }, { itemId: "b", qty: 2 }, { itemId: "a", qty: 0.5 }];
    expect(sameAgain(last, new Set(["a", "c"]))).toEqual({ lines: [{ item: "a", qty: 2 }], missing: ["b"] });
  });
});

describe("quietShops", () => {
  const visits = (customerId: string, total: number, ...days: string[]) => days.map((d) => ({ customerId, total, at: `${d}T08:00:00Z` }));
  const today = "2026-12-22";
  it("lists shops past twice their usual time, the most valuable first", () => {
    const list = quietShops(
      [...visits("small", 100, "2026-10-01", "2026-10-11", "2026-10-21"), ...visits("big", 900, "2026-10-01", "2026-10-08", "2026-10-15"), ...visits("fine", 500, "2026-11-30", "2026-12-10", "2026-12-20")],
      today,
    );
    expect(list.map((s) => s.customerId)).toEqual(["big", "small"]);
    expect(list[0]).toEqual({ customerId: "big", days: 3, value: 2700, lastDay: "2026-10-15", daysSince: 68, every: 7 });
  });
  it("leaves out a shop seen twice, one away for less than two weeks, and one that comes rarely", () => {
    const seen = [...visits("twice", 100, "2026-09-01", "2026-09-08"), ...visits("daily", 100, "2026-12-08", "2026-12-09", "2026-12-10"), ...visits("rare", 100, "2026-08-01", "2026-09-10", "2026-10-20")];
    expect(quietShops(seen, today)).toEqual([]);
  });
});
