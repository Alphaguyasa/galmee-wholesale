import type { Profit } from "@/lib/earnings";
import { addisDay } from "@/lib/galmee/eth-calendar";
import type { XlsxCell, XlsxSheet } from "@/lib/xlsx";

/**
 * One month as an Excel workbook for the owner's accountant: totals and earnings, each day, each item and each shop.
 * Sums are kept in cents so the columns match their total rows.
 */
export type WorkbookSale = { at: string; customerId: string | null; total: number; paid: number };
export type WorkbookRepayment = { at: string; customerId: string; amount: number };

export type WorkbookReturn = { at: string; customerId: string | null; total: number; offDebt: number; moneyBack: number };

export type WorkbookLabels = {
  sheet: { summary: string; days: string; items: string; shops: string };
  business: string;
  period: string;
  amount: string;
  total: string;
  date: string;
  ethiopianDate: string;
  sales: string;
  salesTotal: string;
  paidAtSale: string;
  credit: string;
  repaid: string;
  moneyIn: string;
  broughtBack: string;
  offDebt: string;
  givenBack: string;
  item: string;
  shop: string;
  walkIn: string;
  sold: string;
  cost: string;
  unknownCost: string;
  earned: string;
  percent: string;
  lostTotal: string;
  returned: string;
  explain: string;
  loss: Record<Profit["losses"][number]["kind"], string>;
};

type Tally = { count: number; total: number; paid: number; credit: number; repaid: number; back: number; offDebt: number; moneyBack: number };
const toCents = (n: number) => Math.round(n * 100);
const empty = (): Tally => ({ count: 0, total: 0, paid: 0, credit: 0, repaid: 0, back: 0, offDebt: 0, moneyBack: 0 });
const WALK_IN = "";

export function monthWorkbook({
  business,
  period,
  sales,
  repayments,
  returns = [],
  profit,
  ethiopian,
  itemName,
  shopName,
  labels: l,
}: {
  business: string;
  period: string;
  sales: readonly WorkbookSale[];
  repayments: readonly WorkbookRepayment[];
  /** Goods taken back in the month; their columns appear only when there are any. */
  returns?: readonly WorkbookReturn[];
  profit: Profit;
  ethiopian: (isoDay: string) => string;
  itemName: (id: string) => string;
  shopName: (id: string) => string;
  labels: WorkbookLabels;
}): XlsxSheet[] {
  const days = new Map<string, Tally>();
  const shops = new Map<string, Tally>();
  const all = empty();
  const each = (at: string, shop: string, change: (t: Tally) => void) => {
    const day = addisDay(new Date(at));
    if (!days.has(day)) days.set(day, empty());
    if (!shops.has(shop)) shops.set(shop, empty());
    change(days.get(day)!);
    change(shops.get(shop)!);
    change(all);
  };
  for (const s of sales)
    each(s.at, s.customerId ?? WALK_IN, (t) => {
      t.count += 1;
      t.total += toCents(s.total);
      t.paid += toCents(s.paid);
      t.credit += Math.max(0, toCents(s.total) - toCents(s.paid));
    });
  for (const r of repayments) each(r.at, r.customerId, (t) => (t.repaid += toCents(r.amount)));
  for (const r of returns)
    each(r.at, r.customerId ?? WALK_IN, (t) => {
      t.back += toCents(r.total);
      t.offDebt += toCents(r.offDebt);
      t.moneyBack += toCents(r.moneyBack);
    });
  const anyBack = returns.length > 0;
  const moneyIn = (t: Tally) => (t.paid + t.repaid - t.moneyBack) / 100;

  const figures = (t: Tally): XlsxCell[] => [t.count, t.total / 100, t.paid / 100, t.credit / 100, t.repaid / 100, ...(anyBack ? [t.back / 100, t.offDebt / 100, t.moneyBack / 100] : []), moneyIn(t)];
  const heads = [l.sales, l.salesTotal, l.paidAtSale, l.credit, l.repaid, ...(anyBack ? [l.broughtBack, l.offDebt, l.givenBack] : []), l.moneyIn];

  const summary: XlsxCell[][] = [
    [l.business, business],
    [l.period, period],
    [],
    [null, l.amount],
    [l.salesTotal, all.total / 100],
    [l.paidAtSale, all.paid / 100],
    [l.credit, all.credit / 100],
    [l.repaid, all.repaid / 100],
    ...(anyBack ? [[l.broughtBack, all.back / 100], [l.offDebt, all.offDebt / 100], [l.givenBack, all.moneyBack / 100]] : []),
    [l.moneyIn, moneyIn(all)],
    [],
    [l.sold, profit.sold],
    ...(profit.soldUnknownCost > 0 ? [[l.unknownCost, profit.soldUnknownCost]] : []),
    [l.cost, profit.cost],
    [l.earned, profit.earned],
    ...(profit.percent === null ? [] : [[l.percent, profit.percent]]),
    [],
    ...profit.losses.map((x): XlsxCell[] => [l.loss[x.kind], x.value]),
    [l.lostTotal, profit.lost],
    ...(profit.returned > 0 ? [[l.returned, profit.returned]] : []),
    [],
    [l.explain],
  ];

  return [
    { name: l.sheet.summary, rows: summary },
    {
      name: l.sheet.days,
      rows: [
        [l.date, l.ethiopianDate, ...heads],
        ...[...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, t]): XlsxCell[] => [day, ethiopian(day), ...figures(t)]),
        [l.total, null, ...figures(all)],
      ],
    },
    {
      name: l.sheet.items,
      rows: [
        [l.item, l.sold, l.cost, l.earned],
        ...profit.items.map((i): XlsxCell[] => [itemName(i.itemId), i.sold, i.cost, i.earned]),
        // Items without a known cost are not in the list, so this row says what the columns above add up to.
        [l.total, (toCents(profit.sold) - toCents(profit.soldUnknownCost)) / 100, profit.cost, profit.earned],
      ],
    },
    {
      name: l.sheet.shops,
      rows: [
        [l.shop, ...heads],
        ...[...shops]
          .map(([id, t]) => ({ name: id === WALK_IN ? l.walkIn : shopName(id), t }))
          .sort((a, b) => b.t.total - a.t.total || a.name.localeCompare(b.name))
          .map(({ name, t }): XlsxCell[] => [name, ...figures(t)]),
        [l.total, ...figures(all)],
      ],
    },
  ];
}
