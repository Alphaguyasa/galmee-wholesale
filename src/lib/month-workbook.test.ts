import { describe, expect, it } from "vitest";
import { computeProfit } from "./earnings";
import { monthWorkbook, type WorkbookLabels } from "./month-workbook";

const labels = {
  sheet: { summary: "Summary", days: "Days", items: "Items", shops: "Shops" },
  business: "Business", period: "Period", amount: "Birr", total: "Total", date: "Date", ethiopianDate: "Eth", sales: "Sales", salesTotal: "Sales total",
  paidAtSale: "Paid at sale", credit: "On credit", repaid: "Repaid", moneyIn: "Money in", broughtBack: "Back", offDebt: "Off debt", givenBack: "Given back", item: "Item", shop: "Shop", walkIn: "Walk-in",
  sold: "Sold", cost: "Cost", unknownCost: "No cost", earned: "Earned", percent: "Percent", lostTotal: "Lost", returned: "Returned", explain: "Before rent",
  loss: { damaged: "Damaged", expired: "Expired", own_use: "Own use", count: "Count", other: "Other" },
} satisfies WorkbookLabels;

const profit = computeProfit(
  [{ itemId: "sugar", qty: 2, price: 50.1 }, { itemId: "oil", qty: 1, price: 30 }],
  [
    { itemId: "sugar", type: "out", qty: 2, reason: "sale", cost: 40 },
    { itemId: "oil", type: "out", qty: 1, reason: "sale", cost: 0 },
  ],
);
const book = monthWorkbook({
  business: "Test Wholesale",
  period: "Tahsas 2019",
  sales: [
    { at: "2026-12-10T08:00:00Z", customerId: "a", total: 100.2, paid: 20.1 },
    // 22:30 UTC is already the next day in Addis Ababa.
    { at: "2026-12-10T22:30:00Z", customerId: null, total: 30, paid: 30 },
  ],
  repayments: [{ at: "2026-12-11T09:00:00Z", customerId: "b", amount: 500 }],
  profit,
  ethiopian: (d) => `e ${d}`,
  itemName: (id) => id,
  shopName: (id) => `Shop ${id}`,
  labels,
});
const [summary, days, items, shops] = book;

describe("monthWorkbook", () => {
  it("adds up the month", () => {
    const value = (label: string) => summary.rows.find((r) => r[0] === label)?.[1];
    expect(["Sales total", "Paid at sale", "On credit", "Repaid", "Money in"].map(value)).toEqual([130.2, 50.1, 80.1, 500, 550.1]);
    expect(["Sold", "No cost", "Cost", "Earned"].map(value)).toEqual([130.2, 30, 80, 20.2]);
  });
  it("puts each sale and repayment on its Addis Ababa day", () => {
    expect(days.rows.slice(1, -1)).toEqual([
      ["2026-12-10", "e 2026-12-10", 1, 100.2, 20.1, 80.1, 0, 20.1],
      ["2026-12-11", "e 2026-12-11", 1, 30, 30, 0, 500, 530],
    ]);
  });
  it("lists the shops by what they bought, one that only paid back included", () => {
    expect(shops.rows.slice(1, -1).map((r) => r[0])).toEqual(["Shop a", "Walk-in", "Shop b"]);
  });
  it("takes money given back out of the money in, and adds its columns only when something came back", () => {
    expect(days.rows[0]).not.toContain("Back");
    const [s, d] = monthWorkbook({
      business: "Test Wholesale", period: "Tahsas 2019", profit, ethiopian: (x) => x, itemName: (id) => id, shopName: (id) => id, labels, repayments: [],
      sales: [{ at: "2026-12-10T08:00:00Z", customerId: "a", total: 100, paid: 60 }],
      returns: [{ at: "2026-12-11T08:00:00Z", customerId: "a", total: 50, offDebt: 40, moneyBack: 10 }],
    });
    expect(d.rows).toEqual([
      ["Date", "Eth", "Sales", "Sales total", "Paid at sale", "On credit", "Repaid", "Back", "Off debt", "Given back", "Money in"],
      ["2026-12-10", "2026-12-10", 1, 100, 60, 40, 0, 0, 0, 0, 60],
      ["2026-12-11", "2026-12-11", 0, 0, 0, 0, 0, 50, 40, 10, -10],
      ["Total", null, 1, 100, 60, 40, 0, 50, 40, 10, 50],
    ]);
    expect(s.rows.find((r) => r[0] === "Money in")?.[1]).toBe(50);
  });
  it("has columns that match their total rows", () => {
    for (const [sheet, first] of [[days, 2], [items, 1], [shops, 1]] as const) {
      const total = sheet.rows.at(-1)!;
      for (let c = first; c < total.length; c++) expect(sheet.rows.slice(1, -1).reduce((s, r) => s + Number(r[c]), 0)).toBeCloseTo(Number(total[c]), 2);
    }
  });
});
