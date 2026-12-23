import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReportBody } from "@/components/galmee/report-screen";
import { createReportFetcher, tileValue } from "@/lib/galmee/report";
import { reportCsv } from "@/lib/galmee/report-csv";
import { resolveChoice } from "@/lib/galmee/period-picker";
import { collectionsByStaff } from "./staff-collections";
import { ageingRow, repaymentRow, returnRow, RETURNS_REPORT, runnerClient, saleRow, salesByItem, salesByShop, SOURCES, staffRow, WHOLESALE_REPORTS, type Range } from "./reports";

const def = (key: string) => WHOLESALE_REPORTS.find((d) => d.key === key)!;

describe("wholesale report rows", () => {
  it("splits a sale into paid and credit, with the shop name", () => {
    expect(saleRow({ id: "s1", created_at: "2026-11-25T08:00:00Z", total: "1500.00", paid: "400", customers: { name: "Abebe Shop" } })).toEqual({
      id: "s1",
      created_at: "2026-11-25T08:00:00Z",
      customer: "Abebe Shop",
      total: 1500,
      paid: 400,
      credit: 1100,
    });
    // A walk-in sale paid in full has no shop and no credit; overpaid never gives negative credit.
    expect(saleRow({ id: "s2", created_at: "x", total: 100, paid: 120, customers: null })).toMatchObject({ customer: "", credit: 0 });
  });

  it("keeps a repayment's method and reference", () => {
    expect(repaymentRow({ id: "p1", created_at: "x", amount: "250.50", method: "telebirr", reference: null, customers: { name: "Kedir" } })).toEqual({
      id: "p1",
      created_at: "x",
      customer: "Kedir",
      amount: 250.5,
      method: "telebirr",
      reference: "",
    });
    expect(repaymentRow({ id: "p2", created_at: "x", amount: 1, method: "cash" }, (m) => (m === "cash" ? "ጥሬ ገንዘብ" : m)).method).toBe("ጥሬ ገንዘብ");
  });

  it("keys ageing lines by customer and turns numeric strings into numbers", () => {
    expect(
      ageingRow({ customer_id: "c1", name: "Lemma", phone: "0911", total: "900", days_0_30: "100", days_31_60: "300", days_over_60: "500", oldest_days: 75 }),
    ).toMatchObject({ id: "c1", total: 900, days_over_60: 500, oldest_days: 75 });
  });
});

describe("runner client", () => {
  it("passes the kit's period and row cap to the named runner", async () => {
    const seen: (Range | null)[] = [];
    const client = runnerClient({
      [SOURCES.sales]: (range, limit) => {
        seen.push(range);
        return Promise.resolve({ data: [{ id: "a", limit }], error: null });
      },
    });
    const fetch = createReportFetcher(client);
    const r = await fetch(def("sales"), { from: "2026-11-24T21:00:00.000Z", to: "2026-11-25T21:00:00.000Z" });
    expect(seen).toEqual([{ from: "2026-11-24T21:00:00.000Z", to: "2026-11-25T21:00:00.000Z" }]);
    expect(r.rows).toEqual([{ id: "a", limit: 10_001 }]);
  });

  it("fails an unknown source instead of guessing", async () => {
    const fetch = createReportFetcher(runnerClient({}));
    await expect(fetch(def("sales"), { from: "a", to: "b" })).rejects.toThrow("unknown_report_source:wh:sales");
  });
});

describe("wholesale reports", () => {
  const sales = [
    saleRow({ id: "1", created_at: "2026-11-25T06:00:00Z", total: 1000, paid: 0, customers: { name: "A" } }),
    saleRow({ id: "2", created_at: "2026-11-25T07:00:00Z", total: 600, paid: 600, customers: { name: "B" } }),
    saleRow({ id: "3", created_at: "2026-11-25T08:00:00Z", total: 450.5, paid: 200, customers: { name: "C" } }),
  ];

  it("sales tiles add up to the rows", () => {
    const t = Object.fromEntries(def("sales").tiles.map((x) => [x.key, tileValue(x, sales)]));
    expect(t).toEqual({ total: 2050.5, credit: 1250.5, paid: 800, count: 3 });
  });

  it("ageing report shows the bucket columns", () => {
    const rows = [ageingRow({ customer_id: "c1", name: "Lemma Suq", phone: "0911", total: 900, days_0_30: 100, days_31_60: 300, days_over_60: 500, oldest_days: 75 })];
    const html = renderToStaticMarkup(
      createElement(ReportBody, {
        def: def("ageing"),
        lang: "en",
        period: resolveChoice({ kind: "today" }, "2026-11-26", "en"),
        load: { state: "ready", rows, tooMany: false, stale: false, fetchedAt: 0 },
      }),
    );
    for (const h of ["Shop", "Owed", "0-30 days", "31-60 days", "Over 60", "Oldest (days)"]) expect(html).toContain(h);
    expect(html).toContain("Lemma Suq");
    expect(html).toContain("500.00 ETB");
  });

  it("Amharic CSV keeps the ዱቤ header and opens in Excel", () => {
    const csv = reportCsv(sales, def("sales").columns, "am");
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    const [header, first] = csv.text.slice(1).split("\r\n");
    expect(header.split(",")).toEqual(["ቀን", "ቀን (ዓ.ም.)", "ሱቅ", "ጠቅላላ", "የተከፈለ", "ዱቤ"]);
    expect(first.split(",").slice(-4)).toEqual(["A", "1000", "0", "1000"]);
  });

  it("staff report: one line per member, unknown recorder named, tiles add up", () => {
    const rows = collectionsByStaff(
      [
        { userId: "u1", amount: 300, method: "cash", refTable: "sales", customerId: null },
        { userId: "u1", amount: 200, method: "telebirr", refTable: null, customerId: "c1" },
        { userId: null, amount: 50, method: "cash", refTable: null, customerId: "c2" },
      ],
      new Map([["u1", "Abebe"]]),
    ).map((r) => staffRow(r, "Unknown"));
    expect(rows).toEqual([
      { id: "u1", name: "Abebe", counter: 300, repaid: 200, repayment_count: 1, cash: 300, total: 500 },
      { id: "unknown", name: "Unknown", counter: 0, repaid: 50, repayment_count: 1, cash: 50, total: 50 },
    ]);
    const t = Object.fromEntries(def("staff").tiles.map((x) => [x.key, tileValue(x, rows)]));
    expect(t).toEqual({ total: 550, cash: 350, repaid: 250, count: 2 });
    const html = renderToStaticMarkup(
      createElement(ReportBody, {
        def: def("staff"),
        lang: "en",
        period: resolveChoice({ kind: "today" }, "2026-11-26", "en"),
        load: { state: "ready", rows, tooMany: false, stale: false, fetchedAt: 0 },
      }),
    );
    for (const h of ["Taken in by", "At the counter", "Paid back", "Cash in hand", "Abebe", "550.00 ETB"]) expect(html).toContain(h);
  });

  it("every report has a title, tiles and columns in all three languages", () => {
    for (const d of WHOLESALE_REPORTS) {
      for (const s of [d.title, ...d.tiles.map((t) => t.label), ...d.columns.map((c) => c.label)]) {
        expect(Object.keys(s).sort()).toEqual(["am", "en", "om"]);
        expect(Object.values(s).every((v) => v.trim() !== "")).toBe(true);
      }
    }
  });
});

describe("goods brought back", () => {
  it("come off the item's quantity, money and margin", () => {
    const items = new Map([["oil", { name: "Oil", unit: "can", cost: 800 }]]);
    expect(salesByItem([{ itemId: "oil", qty: 3, price: 900 }], items, "?", [{ itemId: "oil", qty: 1, price: 900 }])).toEqual([
      { id: "oil", item: "Oil", unit: "can", qty: 2, revenue: 1800, margin: 200 },
    ]);
  });
  it("make a report row, with every column of the report filled", () => {
    const row = returnRow({ id: "r1", at: "2026-12-22T08:00:00Z", customer: "Shop", reason: "Wrong item", total: 100, offDebt: 80, moneyBack: 20 });
    for (const c of RETURNS_REPORT.columns) expect(row[c.key]).not.toBeUndefined();
  });
});

describe("salesByItem", () => {
  const items = new Map([
    ["oil", { name: "Cooking oil 3L", unit: "jerrycan", cost: 800 }],
    ["sugar", { name: "Sugar 50kg", unit: "bag", cost: 0 }],
  ]);
  it("sums quantity and money per item, most money first, margin at today's cost", () => {
    const rows = salesByItem([
      { itemId: "oil", qty: 2, price: 950 },
      { itemId: "sugar", qty: 1, price: 4200 },
      { itemId: "oil", qty: 1, price: 900 },
      { itemId: "gone", qty: 1, price: 10 },
      { itemId: "oil", qty: 0, price: 950 },
    ], items, "?");
    expect(rows).toEqual([
      { id: "sugar", item: "Sugar 50kg", unit: "bag", qty: 1, revenue: 4200, margin: null },
      { id: "oil", item: "Cooking oil 3L", unit: "jerrycan", qty: 3, revenue: 2800, margin: 400 },
      { id: "gone", item: "?", unit: "", qty: 1, revenue: 10, margin: null },
    ]);
  });
});

describe("salesByShop", () => {
  it("sums sales per shop, biggest first, walk-in sales together", () => {
    const rows = salesByShop([
      { customerId: "a", name: "Abdi Shop", total: 1000, paid: 200 },
      { customerId: null, name: null, total: 300, paid: 300 },
      { customerId: "a", name: "Abdi Shop", total: 500, paid: 500 },
      { customerId: "b", name: "Hawi", total: 2000, paid: 0 },
    ], "Walk-in");
    expect(rows).toEqual([
      { id: "b", customer: "Hawi", sale_count: 1, total: 2000, back: 0, kept: 2000, paid: 0, credit: 2000 },
      { id: "a", customer: "Abdi Shop", sale_count: 2, total: 1500, back: 0, kept: 1500, paid: 700, credit: 800 },
      { id: "-", customer: "Walk-in", sale_count: 1, total: 300, back: 0, kept: 300, paid: 300, credit: 0 },
    ]);
  });

  it("takes off what came back, also from an older sale and from a buyer not in the book", () => {
    const rows = salesByShop(
      [{ customerId: "a", name: "Abdi Shop", total: 1000, paid: 0 }, { customerId: "b", name: "Hawi", total: 900, paid: 900 }, { customerId: null, name: null, total: 50, paid: 50 }],
      "Walk-in",
      [
        { customerId: "a", name: "Abdi Shop", total: 400.1, offDebt: 400.1 },
        { customerId: "c", name: "Lemi", total: 70, offDebt: 20 },
        { customerId: null, name: null, total: 50, offDebt: 0 },
      ],
    );
    expect(rows).toEqual([
      { id: "b", customer: "Hawi", sale_count: 1, total: 900, back: 0, kept: 900, paid: 900, credit: 0 },
      { id: "a", customer: "Abdi Shop", sale_count: 1, total: 1000, back: 400.1, kept: 599.9, paid: 0, credit: 599.9 },
      { id: "-", customer: "Walk-in", sale_count: 1, total: 50, back: 50, kept: 0, paid: 50, credit: 0 },
      { id: "c", customer: "Lemi", sale_count: 0, total: 0, back: 70, kept: -70, paid: 0, credit: -20 },
    ]);
  });
});
