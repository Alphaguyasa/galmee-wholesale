import { describe, expect, it } from "vitest";
import { buildLoadout, withoutReturned, type LoadoutItem, type LoadoutSale } from "./loadout";

const items = new Map<string, LoadoutItem>([
  ["oil", { itemId: "oil", name: "Cooking oil 3L", unit: "jerrycan" }],
  ["sugar", { itemId: "sugar", name: "Sugar 50kg", unit: "bag" }],
  ["soap", { itemId: "soap", name: "Soap", unit: "carton" }],
]);
const sale = (saleId: string, customerId: string, at: string, total: number, paid: number, lines: [string, number][]): LoadoutSale => ({
  saleId, customerId, customerName: `Shop ${customerId}`, createdAt: `2026-12-15T${at}:00Z`, total, paid,
  lines: lines.map(([itemId, qty]) => ({ itemId, qty })),
});

describe("buildLoadout", () => {
  const out = buildLoadout([
    sale("s3", "B", "09:00", 900, 0, [["sugar", 1], ["oil", 2]]),
    sale("s1", "A", "07:30", 1200, 200, [["oil", 4]]),
    sale("s2", "A", "08:10", 300, 300, [["oil", 1], ["soap", 1]]),
  ], items);

  it("sums every item for the truck, most first, with how many shops take it", () => {
    expect(out.pick.map((p) => [p.itemId, p.qty, p.shops])).toEqual([["oil", 7, 2], ["soap", 1, 1], ["sugar", 1, 1]]);
  });

  it("lists shops in the order of their first sale, one block per shop with its lines merged", () => {
    expect(out.drops.map((d) => d.customerId)).toEqual(["A", "B"]);
    expect(out.drops[0]).toMatchObject({ saleCount: 2, total: 1500, unpaid: 1000 });
    expect(out.drops[0].lines.map((l) => [l.itemId, l.qty])).toEqual([["oil", 5], ["soap", 1]]);
  });

  it("adds up the day and what is still to collect", () => {
    expect([out.total, out.unpaid]).toEqual([2400, 1900]);
  });

  it("is empty on a day without sales, and keeps unknown items visible", () => {
    expect(buildLoadout([], items)).toEqual({ pick: [], drops: [], total: 0, unpaid: 0 });
    const x = buildLoadout([sale("s", "C", "10:00", 10, 10, [["gone", 2], ["oil", 0]])], items);
    expect(x.pick).toEqual([{ itemId: "gone", name: "?", unit: "", qty: 2, shops: 1 }]);
  });
});

describe("withoutReturned", () => {
  const sales = [sale("s1", "A", "07:30", 1200, 200, [["oil", 4], ["soap", 1]]), sale("s2", "B", "08:10", 300, 0, [["oil", 1]])];
  it("takes off what came back, and leaves out a sale that came back whole", () => {
    const left = withoutReturned(sales, [
      { saleId: "s1", total: 600, moneyBack: 0, lines: [{ itemId: "oil", qty: 1 }] },
      { saleId: "s1", total: 100, moneyBack: 50, lines: [{ itemId: "oil", qty: 1 }] },
      { saleId: "s2", total: 300, moneyBack: 0, lines: [{ itemId: "oil", qty: 1 }] },
    ]);
    expect(left).toEqual([{ ...sales[0], total: 500, paid: 150, lines: [{ itemId: "oil", qty: 2 }, { itemId: "soap", qty: 1 }] }]);
  });
  it("changes nothing when nothing came back", () => expect(withoutReturned(sales, [])).toBe(sales));
});
