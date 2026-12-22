import "server-only";
import type { AppLocale } from "@/i18n/routing";
import { computeProfit, type ItemProfit, type Profit } from "@/lib/earnings";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** Rows read for one period. Past this the figures would be partial, so none are shown. */
const ROW_CAP = 40_000;
const TOP = 10;

type Named = ItemProfit & { name: string };
export type EarningsDTO = Omit<Profit, "items"> & { best: Named[]; atLoss: Named[] };

/** Owners and managers only: it shows what the business earns. Null when the period holds too many sales to add up here. */
export async function getEarnings(range: { from: string; to: string }, locale: AppLocale): Promise<EarningsDTO | null> {
  const { profile } = await getSession();
  if (profile.role === "staff") throw new Error("not_allowed");
  const supabase = await createClient();
  const [sales, movements] = await Promise.all([
    readPages(
      (a, b) =>
        supabase.from("sales").select("id, sale_lines(item_id, qty, price)").gte("created_at", range.from).lt("created_at", range.to).order("id").range(a, b),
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
  ]);
  if (sales.capped || movements.capped) return null;
  const { items, ...totals } = computeProfit(
    sales.rows.flatMap((s) => s.sale_lines.map((l) => ({ itemId: l.item_id, qty: Number(l.qty), price: Number(l.price) }))),
    movements.rows.map((m) => ({ itemId: m.item_id, type: m.type, qty: Number(m.qty), reason: m.reason, cost: Number(m.stock_batches?.cost ?? 0) })),
  );
  const best = items.filter((i) => i.earned > 0).slice(0, TOP);
  const atLoss = items.filter((i) => i.earned < 0).reverse().slice(0, TOP);
  const rows = await readByIds(
    [...best, ...atLoss].map((i) => i.itemId),
    (some, a, b) => supabase.from("items").select("id, name_en, name_am, name_om").in("id", some).order("id").range(a, b),
  );
  const names = new Map(rows.map((r) => [r.id, (locale === "am" ? r.name_am : locale === "om" ? r.name_om : null) || r.name_en]));
  const named = (list: ItemProfit[]) => list.map((i) => ({ ...i, name: names.get(i.itemId) ?? "?" }));
  return { ...totals, best: named(best), atLoss: named(atLoss) };
}
