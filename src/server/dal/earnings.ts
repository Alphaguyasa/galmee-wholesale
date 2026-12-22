import "server-only";
import type { AppLocale } from "@/i18n/routing";
import { computeProfit, type ItemProfit, type Profit } from "@/lib/earnings";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { returnTotals } from "@/lib/sale-return";
import { listReturns } from "./returns";
import { getSession } from "./session";

/** Rows read for one period. Past this the figures would be partial, so none are shown. */
const ROW_CAP = 40_000;
const TOP = 10;

type Named = ItemProfit & { name: string };
export type EarningsDTO = Omit<Profit, "items"> & { best: Named[]; atLoss: Named[]; /** Goods brought back in the period, already taken out of `sold`. */ broughtBack: number };

/** Owners and managers only: it shows what the business earns. Null when the period holds too many sales to add up here. */
async function loadEarnings(range: { from: string; to: string }) {
  const { profile } = await getSession();
  if (profile.role === "staff") throw new Error("not_allowed");
  const supabase = await createClient();
  const [sales, movements, returns, restocked] = await Promise.all([
    readPages(
      (a, b) =>
        supabase
          .from("sales")
          .select("id, created_at, customer_id, total, paid, sale_lines(item_id, qty, price)")
          .gte("created_at", range.from)
          .lt("created_at", range.to)
          .order("id")
          .range(a, b),
      ROW_CAP,
    ),
    readPages(
      (a, b) =>
        supabase
          .from("stock_movements")
          .select("item_id, type, qty, reason, stock_batches(cost)")
          .in("type", ["out", "adjust"])
          .gte("created_at", range.from)
          .lt("created_at", range.to)
          .order("id")
          .range(a, b),
      ROW_CAP,
    ),
    listReturns(range.from, range.to),
    readPages(
      (a, b) =>
        supabase
          .from("stock_movements")
          .select("item_id, qty, stock_batches(cost)")
          .eq("type", "in")
          .eq("ref_table", "wh_sale_returns")
          .gte("created_at", range.from)
          .lt("created_at", range.to)
          .order("id")
          .range(a, b),
      ROW_CAP,
    ),
  ]);
  if (sales.capped || movements.capped || restocked.capped) return null;
  const profit = computeProfit(
    sales.rows.flatMap((s) => s.sale_lines.map((l) => ({ itemId: l.item_id, qty: Number(l.qty), price: Number(l.price) }))),
    movements.rows.map((m) => ({ itemId: m.item_id, type: m.type, qty: Number(m.qty), reason: m.reason, cost: Number(m.stock_batches?.cost ?? 0) })),
    {
      lines: returns.flatMap((r) => r.lines),
      stock: restocked.rows.map((m) => ({ itemId: m.item_id, qty: Number(m.qty), cost: Number(m.stock_batches?.cost ?? 0) })),
    },
  );
  return { profit, sales: sales.rows, returns };
}

async function itemNames(items: readonly ItemProfit[], locale: AppLocale): Promise<Map<string, string>> {
  const supabase = await createClient();
  const rows = await readByIds(
    [...new Set(items.map((i) => i.itemId))],
    (some, a, b) => supabase.from("items").select("id, name_en, name_am, name_om").in("id", some).order("id").range(a, b),
  );
  return new Map(rows.map((r) => [r.id, (locale === "am" ? r.name_am : locale === "om" ? r.name_om : null) || r.name_en]));
}

/** The earnings with the ten best items and the ten that lost the most, for the screen. */
export async function getEarnings(range: { from: string; to: string }, locale: AppLocale): Promise<EarningsDTO | null> {
  const loaded = await loadEarnings(range);
  if (!loaded) return null;
  const { items, ...totals } = loaded.profit;
  const best = items.filter((i) => i.earned > 0).slice(0, TOP);
  const atLoss = items.filter((i) => i.earned < 0).reverse().slice(0, TOP);
  const names = await itemNames([...best, ...atLoss], locale);
  const named = (list: ItemProfit[]) => list.map((i) => ({ ...i, name: names.get(i.itemId) ?? "?" }));
  const broughtBack = returnTotals(loaded.returns.map((r) => ({ ...r, returned: r.total, count: 1 })));
  return { ...totals, broughtBack: broughtBack.returned, best: named(best), atLoss: named(atLoss) };
}

/** Everything behind the month's Excel file: every item, every sale and every repayment. */
export async function getMonthBook(range: { from: string; to: string }, locale: AppLocale) {
  const loaded = await loadEarnings(range);
  if (!loaded) return null;
  const supabase = await createClient();
  // A repayment is a payment from a shop that is not part of a sale (same rule as the cash report).
  const paid = await readPages(
    (a, b) =>
      supabase
        .from("payments")
        .select("id, created_at, customer_id, amount")
        .is("ref_table", null)
        .not("customer_id", "is", null)
        .gte("created_at", range.from)
        .lt("created_at", range.to)
        .order("id")
        .range(a, b),
    ROW_CAP,
  );
  if (paid.capped) return null;
  const sales = loaded.sales.map((s) => ({ at: s.created_at, customerId: s.customer_id, total: Number(s.total), paid: Number(s.paid) }));
  const repayments = paid.rows.flatMap((p) => (p.customer_id ? [{ at: p.created_at, customerId: p.customer_id, amount: Number(p.amount) }] : []));
  const shopIds = [...new Set([...sales, ...repayments, ...loaded.returns].flatMap((r) => (r.customerId ? [r.customerId] : [])))];
  const [items, shops] = await Promise.all([
    itemNames(loaded.profit.items, locale),
    readByIds(shopIds, (some, a, b) => supabase.from("customers").select("id, name").in("id", some).order("id").range(a, b)),
  ]);
  return { profit: loaded.profit, sales, repayments, returns: loaded.returns, items, shops: new Map(shops.map((c) => [c.id, c.name])) };
}
