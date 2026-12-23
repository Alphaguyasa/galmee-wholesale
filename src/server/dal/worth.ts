import "server-only";
import type { AppLocale } from "@/i18n/routing";
import { businessWorth, type Worth } from "@/lib/business-worth";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getOwedSummary } from "./customers";
import { getSession } from "./session";

const ITEM_CAP = 10_000;
const TOP = 15;

export type WorthDTO = Omit<Worth, "rows"> & { debtors: number; items: number; rows: (Worth["rows"][number] & { name: string; unit: string })[] };

/** Owners and managers only (it shows what goods cost). Hidden items count too: their goods are still in the store. Null when there are too many to add up. */
export async function getWorth(locale: AppLocale): Promise<WorthDTO | null> {
  const { profile } = await getSession();
  if (profile.role === "staff") throw new Error("not_allowed");
  const supabase = await createClient();
  const [items, owed] = await Promise.all([
    readPages(
      (from, to) =>
        supabase
          .from("items")
          .select("id, name_en, name_am, name_om, unit, price, stock_batches(qty, cost, expiry_date)")
          .gt("stock_batches.qty", 0)
          .order("id")
          .range(from, to),
      ITEM_CAP,
    ),
    getOwedSummary(),
  ]);
  if (items.capped) return null;
  const { rows, ...worth } = businessWorth(
    items.rows.map((i) => ({
      id: i.id,
      price: Number(i.price),
      batches: i.stock_batches.map((b) => ({ qty: Number(b.qty), cost: Number(b.cost), expiryDay: b.expiry_date })),
    })),
    Number(owed.totalOwed),
    addisDay(),
  );
  const byId = new Map(items.rows.map((i) => [i.id, i]));
  return {
    ...worth,
    debtors: owed.debtors,
    items: rows.length,
    rows: rows.slice(0, TOP).map((r) => {
      const i = byId.get(r.id)!;
      return { ...r, unit: i.unit, name: (locale === "am" ? i.name_am : locale === "om" ? i.name_om : null) || i.name_en };
    }),
  };
}
