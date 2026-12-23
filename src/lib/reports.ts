/**
 * Wholesale's reports for the Galmee report screen: credit sales, repayments and the ageing
 * snapshot. The kit fetches `from(view).select().gte().lt().order().limit()`; here each
 * "view" name is a small runner that does the real query (with the customer's name joined)
 * and hands back flat rows. RLS does the tenant filtering, as everywhere else.
 */

import type { ReportClient, ReportDef, ReportRow } from "@/lib/galmee/report";
import type { StaffCollectionRow } from "@/lib/staff-collections";

export type Range = { from: string; to: string };
type RunnerResult = { data: ReportRow[] | null; error: { message: string } | null };
/** Runs one report query. `range` is null when the kit did not filter by date. */
export type SourceRunner = (range: Range | null, limit: number) => PromiseLike<RunnerResult>;

/** A ReportClient over named runners, so the kit's fetcher (cache, stale copy, row cap) is reused as is. */
export function runnerClient(runners: Record<string, SourceRunner>): ReportClient {
  return {
    from(view: string) {
      const run = runners[view];
      const range: Partial<Range> = {};
      const filter = {
        gte(_c: string, v: string) {
          range.from = v;
          return filter;
        },
        lt(_c: string, v: string) {
          range.to = v;
          return filter;
        },
        order() {
          return filter;
        },
        limit(n: number): PromiseLike<RunnerResult> {
          if (!run) return Promise.resolve({ data: null, error: { message: `unknown_report_source:${view}` } });
          const r = range.from && range.to ? { from: range.from, to: range.to } : null;
          return run(r, n);
        },
      };
      return { select: () => filter };
    },
    rpc(fn: string) {
      return { limit: () => Promise.resolve({ data: null, error: { message: `unknown_report_source:${fn}` } }) };
    },
  };
}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const cents = (n: number) => Math.round(n * 100) / 100;

type Joined = { customers?: { name?: string | null } | null };

/** A sale with its customer's name and the part given on credit. */
export function saleRow(r: { id: string; created_at: string; total: unknown; paid: unknown } & Joined, walkIn = ""): ReportRow {
  const total = num(r.total);
  const paid = num(r.paid);
  return {
    id: r.id,
    created_at: r.created_at,
    customer: r.customers?.name ?? walkIn,
    total,
    paid,
    credit: cents(Math.max(total - paid, 0)),
  };
}

/** A repayment (a payment not tied to a sale) with the customer's name. */
export function repaymentRow(
  r: { id: string; created_at: string; amount: unknown; method: string; reference?: string | null } & Joined,
  methodLabel: (method: string) => string = (m) => m,
): ReportRow {
  return {
    id: r.id,
    created_at: r.created_at,
    customer: r.customers?.name ?? "",
    amount: num(r.amount),
    method: methodLabel(r.method),
    reference: r.reference ?? "",
  };
}

/** One shop's ageing line, keyed by customer for the table. */
export function ageingRow(r: {
  customer_id: string | null;
  name: string | null;
  phone: string | null;
  total: unknown;
  days_0_30: unknown;
  days_31_60: unknown;
  days_over_60: unknown;
  oldest_days: unknown;
}): ReportRow {
  return {
    id: r.customer_id ?? r.name ?? "",
    name: r.name ?? "",
    phone: r.phone ?? "",
    total: num(r.total),
    days_0_30: num(r.days_0_30),
    days_31_60: num(r.days_31_60),
    days_over_60: num(r.days_over_60),
    oldest_days: num(r.oldest_days),
  };
}

/**
 * One member's takings over the period (see `collectionsByStaff`). `unknown` names the line
 * for payments whose recorder is not (or no longer) a member here.
 */
export function staffRow(r: StaffCollectionRow, unknown: string): ReportRow {
  return {
    id: r.userId ?? "unknown",
    name: r.name ?? unknown,
    counter: r.counter,
    repaid: r.repaid,
    repayment_count: r.repaymentCount,
    cash: r.cash,
    total: r.total,
  };
}

export type SoldLine = { itemId: string; qty: number; price: number };
export type ItemInfo = { name: string; unit: string; cost: number };

/**
 * Sales of the period per item: quantity, money taken (qty × sale price) and the margin at today's cost (cost is
 * the item's current cost, not the cost of the batch sold, so it is an estimate and labelled so). Most money first.
 * What shops brought back in the period (`back`) is taken off again.
 */
export function salesByItem(lines: SoldLine[], items: Map<string, ItemInfo>, unknown: string, back: SoldLine[] = []): ReportRow[] {
  const by = new Map<string, { qty: number; revenue: number }>();
  for (const l of [...lines, ...back.map((b) => ({ ...b, qty: -b.qty }))]) {
    if (!l.qty || Number.isNaN(l.qty)) continue;
    const a = by.get(l.itemId) ?? { qty: 0, revenue: 0 };
    a.qty = Math.round((a.qty + l.qty) * 1000) / 1000;
    a.revenue = cents(a.revenue + l.qty * l.price);
    by.set(l.itemId, a);
  }
  return [...by]
    .map(([id, a]) => {
      const it = items.get(id);
      const cost = it ? cents(a.qty * it.cost) : 0;
      return {
        id,
        item: it?.name ?? unknown,
        unit: it?.unit ?? "",
        qty: a.qty,
        revenue: a.revenue,
        margin: it && it.cost > 0 ? cents(a.revenue - cost) : null,
      };
    })
    .sort((x, y) => num(y.revenue) - num(x.revenue) || String(x.item).localeCompare(String(y.item)));
}

export type ReturnedRow = { id: string; at: string; customer: string | null; reason: string; total: number; offDebt: number; moneyBack: number };

/** One line of the "brought back" report. */
export function returnRow(r: ReturnedRow): ReportRow {
  return { id: r.id, created_at: r.at, customer: r.customer ?? "", total: num(r.total), off_debt: num(r.offDebt), money_back: num(r.moneyBack), reason: r.reason };
}

export type ShopSale = { customerId: string | null; name: string | null; total: number; paid: number };

export type ShopReturn = { customerId: string | null; name: string | null; total: number; offDebt: number };

/**
 * Sales of the period per shop: how many sales, how much bought, what was brought back in the same period (perhaps
 * from an older sale), what the shop kept, paid at the sale, and given on credit less what returns took off its debt.
 * Most kept first. A shop that only brought goods back is there too, so the column adds up to the "brought back" report.
 */
export function salesByShop(sales: ShopSale[], walkIn: string, returns: ShopReturn[] = []): ReportRow[] {
  const by = new Map<string, { name: string; count: number; total: number; paid: number; back: number; credit: number }>();
  const shop = (s: { customerId: string | null; name: string | null }) => {
    const key = s.customerId ?? "-";
    const a = by.get(key) ?? { name: s.customerId ? (s.name ?? "?") : walkIn, count: 0, total: 0, paid: 0, back: 0, credit: 0 };
    by.set(key, a);
    return a;
  };
  for (const s of sales) {
    const a = shop(s);
    a.count += 1;
    a.total = cents(a.total + num(s.total));
    a.paid = cents(a.paid + num(s.paid));
    a.credit = cents(a.credit + Math.max(0, num(s.total) - num(s.paid)));
  }
  for (const b of returns) {
    const a = shop(b);
    a.back = cents(a.back + num(b.total));
    a.credit = cents(a.credit - num(b.offDebt));
  }
  return [...by]
    .map(([id, a]) => ({ id, customer: a.name, sale_count: a.count, total: a.total, back: a.back, kept: cents(a.total - a.back), paid: a.paid, credit: a.credit }))
    .sort((x, y) => y.kept - x.kept || x.customer.localeCompare(y.customer));
}

const L = (en: string, am: string, om: string) => ({ en, am, om });
const DATE = { key: "created_at", label: L("Date", "ቀን", "Guyyaa"), eth_date: true } as const;
const CUSTOMER = { key: "customer", label: L("Shop", "ሱቅ", "Suuqii") } as const;

export const SOURCES = { sales: "wh:sales", repayments: "wh:repayments", ageing: "wh:ageing", staff: "wh:staff", items: "wh:items", shops: "wh:shops", returns: "wh:returns" } as const;

export const WHOLESALE_REPORTS: ReportDef[] = [
  {
    key: "sales",
    title: L("Sales", "ሽያጭ", "Gurgurtaa"),
    source: { view: SOURCES.sales },
    tiles: [
      { key: "total", label: L("Sold", "የተሸጠ", "Kan gurgurame"), agg: "sum", col: "total", money: true },
      { key: "credit", label: L("Given on credit", "በዱቤ የተሰጠ", "Liqaan kenname"), agg: "sum", col: "credit", money: true },
      { key: "paid", label: L("Paid at sale", "በሽያጩ የተከፈለ", "Yeroo gurgurtaa kaffalame"), agg: "sum", col: "paid", money: true },
      { key: "count", label: L("Sales", "ሽያጮች", "Gurgurtaalee"), agg: "count" },
    ],
    columns: [
      DATE,
      CUSTOMER,
      { key: "total", label: L("Total", "ጠቅላላ", "Waliigala"), money: true },
      { key: "paid", label: L("Paid", "የተከፈለ", "Kaffalame"), money: true },
      { key: "credit", label: L("Credit", "ዱቤ", "Liqaa"), money: true },
    ],
  },
  {
    key: "repayments",
    title: L("Repayments", "የተመለሰ ዱቤ", "Liqaa deebi'e"),
    source: { view: SOURCES.repayments },
    tiles: [
      { key: "amount", label: L("Collected", "የተሰበሰበ", "Kan walitti qabame"), agg: "sum", col: "amount", money: true },
      { key: "count", label: L("Repayments", "ክፍያዎች", "Kaffaltii"), agg: "count" },
      { key: "avg", label: L("Average", "አማካይ", "Giddugaleessa"), agg: "avg", col: "amount", money: true },
    ],
    columns: [
      DATE,
      CUSTOMER,
      { key: "amount", label: L("Amount", "መጠን", "Hanga"), money: true },
      { key: "method", label: L("Method", "መንገድ", "Mala") },
      { key: "reference", label: L("Reference", "ማጣቀሻ", "Ragaa") },
    ],
  },
  {
    key: "ageing",
    title: L("Who owes, by age", "ዱቤ በዕድሜ", "Liqaa umuriin"),
    source: { view: SOURCES.ageing },
    tiles: [
      { key: "total", label: L("Owed now", "አሁን ያለ ዱቤ", "Liqaa amma"), agg: "sum", col: "total", money: true },
      { key: "days_over_60", label: L("Over 60 days", "ከ60 ቀን በላይ", "Guyyaa 60 ol"), agg: "sum", col: "days_over_60", money: true },
      { key: "days_31_60", label: L("31-60 days", "31-60 ቀን", "Guyyaa 31-60"), agg: "sum", col: "days_31_60", money: true },
      { key: "count", label: L("Shops owing", "ዱቤ ያለባቸው ሱቆች", "Suuqota liqaa qaban"), agg: "count" },
    ],
    columns: [
      { key: "name", label: L("Shop", "ሱቅ", "Suuqii") },
      { key: "phone", label: L("Phone", "ስልክ", "Bilbila") },
      { key: "total", label: L("Owed", "ዱቤ", "Liqaa"), money: true },
      { key: "days_0_30", label: L("0-30 days", "0-30 ቀን", "Guyyaa 0-30"), money: true },
      { key: "days_31_60", label: L("31-60 days", "31-60 ቀን", "Guyyaa 31-60"), money: true },
      { key: "days_over_60", label: L("Over 60", "ከ60 በላይ", "60 ol"), money: true },
      { key: "oldest_days", label: L("Oldest (days)", "የቆየው (ቀን)", "Kan durii (guyyaa)") },
    ],
  },
  {
    key: "staff",
    title: L("Taken in, by staff", "በሠራተኛ የተሰበሰበ", "Hojjetaan kan walitti qabame"),
    source: { view: SOURCES.staff },
    tiles: [
      { key: "total", label: L("Taken in", "የገባ ገንዘብ", "Maallaqa gale"), agg: "sum", col: "total", money: true },
      { key: "cash", label: L("Cash in hand", "በእጅ ያለ ጥሬ ገንዘብ", "Maallaqa harkaa"), agg: "sum", col: "cash", money: true },
      { key: "repaid", label: L("Paid back", "የተመለሰ ዱቤ", "Liqaa deebi'e"), agg: "sum", col: "repaid", money: true },
      { key: "count", label: L("People", "ሰዎች", "Namoota"), agg: "count" },
    ],
    columns: [
      { key: "name", label: L("Taken in by", "የተቀበለው", "Kan fudhate") },
      { key: "counter", label: L("At the counter", "በሽያጭ ጊዜ", "Yeroo gurgurtaa"), money: true },
      { key: "repaid", label: L("Paid back", "የተመለሰ ዱቤ", "Liqaa deebi'e"), money: true },
      { key: "repayment_count", label: L("Repayments", "ክፍያዎች", "Kaffaltii") },
      { key: "cash", label: L("Cash in hand", "በእጅ ያለ ጥሬ ገንዘብ", "Maallaqa harkaa"), money: true },
      { key: "total", label: L("Total", "ጠቅላላ", "Waliigala"), money: true },
    ],
  },
  {
    key: "items",
    title: L("Sales by item", "ሽያጭ በዕቃ", "Gurgurtaa meeshaan"),
    source: { view: SOURCES.items },
    tiles: [
      { key: "revenue", label: L("Sold", "የተሸጠ", "Kan gurgurame"), agg: "sum", col: "revenue", money: true },
      { key: "margin", label: L("Margin at today's cost", "ትርፍ በዛሬ ወጪ", "Bu'aa baasii har'aatiin"), agg: "sum", col: "margin", money: true },
      { key: "count", label: L("Items sold", "የተሸጡ ዕቃዎች", "Meeshaalee gurguraman"), agg: "count" },
    ],
    columns: [
      { key: "item", label: L("Item", "ዕቃ", "Meeshaa") },
      { key: "unit", label: L("Unit", "መለኪያ", "Safartuu") },
      { key: "qty", label: L("Quantity", "ብዛት", "Baay'ina") },
      { key: "revenue", label: L("Sold for", "የተሸጠበት", "Kan itti gurgurame"), money: true },
      { key: "margin", label: L("Margin (est.)", "ትርፍ (ግምት)", "Bu'aa (tilmaama)"), money: true },
    ],
  },
  {
    key: "shops",
    title: L("Sales by shop", "ሽያጭ በሱቅ", "Gurgurtaa suuqiin"),
    source: { view: SOURCES.shops },
    tiles: [
      { key: "total", label: L("Sold", "የተሸጠ", "Kan gurgurame"), agg: "sum", col: "total", money: true },
      { key: "back", label: L("Brought back", "የተመለሰ ዕቃ", "Meeshaa deebi'e"), agg: "sum", col: "back", money: true },
      { key: "kept", label: L("Left after that", "ከዚያ የቀረው", "Kan hafe"), agg: "sum", col: "kept", money: true },
      { key: "credit", label: L("Given on credit", "በዱቤ የተሰጠ", "Liqaan kenname"), agg: "sum", col: "credit", money: true },
      { key: "count", label: L("Shops", "ሱቆች", "Suuqota"), agg: "count" },
    ],
    columns: [
      CUSTOMER,
      { key: "sale_count", label: L("Sales", "ሽያጮች", "Gurgurtaalee") },
      { key: "total", label: L("Bought", "የገዛው", "Kan bite"), money: true },
      { key: "back", label: L("Brought back", "የመለሰው", "Kan deebise"), money: true },
      { key: "kept", label: L("Kept", "የቀረው", "Kan hambise"), money: true },
      { key: "paid", label: L("Paid at sale", "በሽያጩ የተከፈለ", "Yeroo gurgurtaa kaffalame"), money: true },
      { key: "credit", label: L("On credit", "በዱቤ", "Liqaan"), money: true },
    ],
  },
];

/** Listed after the others once the business's database can record returns. */
export const RETURNS_REPORT: ReportDef = {
  key: "returns",
  title: L("Brought back", "የተመለሰ ዕቃ", "Meeshaa deebi'e"),
  source: { view: SOURCES.returns },
  tiles: [
    { key: "total", label: L("Goods brought back", "የተመለሰ ዕቃ", "Meeshaa deebi'e"), agg: "sum", col: "total", money: true },
    { key: "off_debt", label: L("Taken off debts", "ከዕዳ የተቀነሰ", "Liqii irraa kan hir'ate"), agg: "sum", col: "off_debt", money: true },
    { key: "money_back", label: L("Money given back", "የተመለሰ ገንዘብ", "Maallaqa deebi'e"), agg: "sum", col: "money_back", money: true },
    { key: "count", label: L("Times", "ጊዜ", "Yeroo"), agg: "count" },
  ],
  columns: [
    DATE,
    CUSTOMER,
    { key: "total", label: L("Goods", "ዕቃ", "Meeshaa"), money: true },
    { key: "off_debt", label: L("Off the debt", "ከዕዳ", "Liqii irraa"), money: true },
    { key: "money_back", label: L("In money", "በገንዘብ", "Maallaqaan"), money: true },
    { key: "reason", label: L("Reason", "ምክንያት", "Sababa") },
  ],
};
