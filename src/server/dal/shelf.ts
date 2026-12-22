import "server-only";
import type { AppLocale } from "@/i18n/routing";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { findPriceProblems, type CheckedItem, type PriceKind, type PriceProblem } from "@/lib/price-check";
import { readPages } from "@/lib/read-pages";
import type { CountItem } from "@/lib/shelf-count";
import { slowStock, type SlowItem } from "@/lib/slow-stock";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";
import { getWholesalePrices, setItemWholesalePrice } from "./wholesale-prices";

/** Far more items than a town wholesaler lists. */
const ITEM_CAP = 10_000;

function pickName(row: { name_en: string; name_am: string | null; name_om: string | null }, locale: AppLocale): string {
  return (locale === "am" ? row.name_am : locale === "om" ? row.name_om : null) || row.name_en;
}

/** Every item on sale with its prices and the newest delivery's cost. For owners and managers: it shows costs. */
export async function listPricedItems(locale: AppLocale): Promise<CheckedItem[]> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("items")
        .select("id, name_en, name_am, name_om, unit, price, cost, stock_batches(cost)")
        .eq("active", true)
        .gt("stock_batches.cost", 0)
        .order("received_at", { referencedTable: "stock_batches", ascending: false })
        .limit(1, { referencedTable: "stock_batches" })
        .order("id")
        .range(from, to),
    ITEM_CAP,
  );
  const wholesale = await getWholesalePrices(rows.map((i) => i.id));
  return rows.map((i) => ({
    id: i.id,
    name: pickName(i, locale),
    unit: i.unit,
    cost: Number(i.stock_batches[0]?.cost ?? i.cost),
    retail: Number(i.price),
    wholesale: wholesale.get(i.id) ?? null,
  }));
}

/** Selling and wholesale prices that no longer fit what the newest delivery cost. */
export async function getPriceCheck(locale: AppLocale): Promise<{ problems: PriceProblem[]; markup: Record<PriceKind, number | null> }> {
  return findPriceProblems(await listPricedItems(locale));
}

/** Saves one price, only if it is still the one the screen showed. */
export async function setPrice(input: { item: string; kind: PriceKind; shown: number; price: number }): Promise<"ok" | "changed" | "failed"> {
  const supabase = await createClient();
  if (input.kind === "wholesale") {
    const now = (await getWholesalePrices([input.item])).get(input.item);
    if (now !== input.shown) return "changed";
    return (await setItemWholesalePrice(input.item, input.price)) ? "ok" : "failed";
  }
  const { data, error } = await supabase
    .from("items")
    .update({ price: input.price })
    .eq("id", input.item)
    .eq("price", input.shown)
    .select("id")
    .maybeSingle();
  if (error) return "failed";
  return data ? "ok" : "changed";
}

type SlowDTO = SlowItem<{
  id: string;
  name: string;
  unit: string;
  batches: { qty: number; cost: number; receivedDay: string; expiryDay: string | null }[];
  lastSoldDay: string | null;
}>;

/** Goods in stock with no sale for `days`, and the money in them. */
export async function getSlowStock(days: number, locale: AppLocale): Promise<{ rows: SlowDTO[]; total: number }> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("items")
        .select("id, name_en, name_am, name_om, unit, stock_batches(qty, cost, received_at, expiry_date), stock_movements(created_at)")
        .eq("active", true)
        .gt("stock_batches.qty", 0)
        .eq("stock_movements.type", "out")
        .order("created_at", { referencedTable: "stock_movements", ascending: false })
        .limit(1, { referencedTable: "stock_movements" })
        .order("id")
        .range(from, to),
    ITEM_CAP,
  );
  return slowStock(
    rows.map((i) => ({
      id: i.id,
      name: pickName(i, locale),
      unit: i.unit,
      batches: i.stock_batches.map((b) => ({
        qty: Number(b.qty),
        cost: Number(b.cost),
        receivedDay: addisDay(new Date(b.received_at)),
        expiryDay: b.expiry_date,
      })),
      lastSoldDay: i.stock_movements[0] ? addisDay(new Date(i.stock_movements[0].created_at)) : null,
    })),
    days,
    addisDay(),
  );
}

/** Every item with goods on the books, for counting the store. */
export async function listCountItems(locale: AppLocale): Promise<CountItem[]> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("items")
        .select("id, name_en, name_am, name_om, unit, stock_batches(id, batch_no, qty, cost, received_at)")
        .eq("active", true)
        .gt("stock_batches.qty", 0)
        .order("received_at", { referencedTable: "stock_batches" })
        .order("name_en")
        .order("id")
        .range(from, to),
    ITEM_CAP,
  );
  return rows
    .filter((i) => i.stock_batches.length > 0)
    .map((i) => ({
      id: i.id,
      name: pickName(i, locale),
      names: [i.name_en, i.name_am, i.name_om].flatMap((n) => (n ? [n] : [])),
      unit: i.unit,
      batches: i.stock_batches.map((b) => ({ id: b.id, batchNo: b.batch_no, qty: Number(b.qty), cost: Number(b.cost), receivedAt: b.received_at })),
    }));
}
