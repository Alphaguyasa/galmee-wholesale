import "server-only";
import { sameName } from "@/lib/same-name";
import { keptQty } from "@/lib/net-of-returns";
import { createClient } from "@/lib/supabase/server";
import { itemKey, type ItemImportRow } from "@/lib/item-import";
import { readByIds, readPages } from "@/lib/read-pages";
import { getWholesalePrices } from "@/server/dal/wholesale-prices";

export type ItemRowDTO = {
  id: string;
  name: string;
  unit: string;
  price: number;
  cost: number;
  onHand: number;
  reorderLevel: number;
  /** Price for wholesale buyers, or null when the item has none. */
  wholesalePrice: number | null;
};

type Locale = "am" | "om" | "en";

function pickName(row: { name_en: string; name_am: string | null; name_om: string | null }, locale: Locale): string {
  if (locale === "am" && row.name_am) return row.name_am;
  if (locale === "om" && row.name_om) return row.name_om;
  return row.name_en;
}

/** Quantity on hand per item. */
async function onHandOf(ids: string[]): Promise<Map<string, number>> {
  const supabase = await createClient();
  const rows = await readByIds(ids, (some, from, to) =>
    supabase.from("item_stock").select("item_id, qty_on_hand").in("item_id", some).order("item_id").range(from, to),
  );
  return new Map(rows.flatMap((s) => (s.item_id ? [[s.item_id, Number(s.qty_on_hand ?? 0)]] : [])));
}

/** Rows a list screen shows before it asks to search. */
export const LIST_ROWS = 300;
/** Far more items than a store keeps; only a guard against reading for ever. */
const ITEM_CAP = 10_000;

/** Every active item with quantity on hand. Low stock first, then by name. `query` is already sanitised. */
export async function listItems(query: string, locale: Locale): Promise<ItemRowDTO[]> {
  const supabase = await createClient();
  const { rows: items } = await readPages((from, to) => {
    let request = supabase.from("items").select("id, name_en, name_am, name_om, unit, price, cost, reorder_level").eq("active", true);
    if (query) request = request.or(`name_en.ilike.*${query}*,name_am.ilike.*${query}*,name_om.ilike.*${query}*,sku.ilike.*${query}*`);
    return request.order("name_en").order("id").range(from, to);
  }, ITEM_CAP);
  if (items.length === 0) return [];

  const ids = items.map((i) => i.id);
  const [onHand, wholesale] = await Promise.all([onHandOf(ids), getWholesalePrices(ids)]);

  return items
    .map((row) => ({
      id: row.id,
      name: pickName(row, locale),
      unit: row.unit,
      price: row.price,
      cost: row.cost,
      onHand: onHand.get(row.id) ?? 0,
      reorderLevel: row.reorder_level,
      wholesalePrice: wholesale.get(row.id) ?? null,
    }))
    .sort((a, b) => Number(b.onHand <= b.reorderLevel) - Number(a.onHand <= a.reorderLevel));
}

export async function getItem(id: string, locale: Locale): Promise<ItemRowDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .select("id, name_en, name_am, name_om, unit, price, cost, reorder_level")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("item_load_failed");
  if (!data) return null;
  const [{ data: stock, error: stockError }, wholesale] = await Promise.all([
    supabase.from("item_stock").select("qty_on_hand").eq("item_id", id).maybeSingle(),
    getWholesalePrices([id]),
  ]);
  if (stockError) throw new Error("item_stock_failed");
  return {
    id: data.id,
    name: pickName(data, locale),
    unit: data.unit,
    price: data.price,
    cost: data.cost,
    onHand: stock?.qty_on_hand ?? 0,
    reorderLevel: data.reorder_level,
    wholesalePrice: wholesale.get(id) ?? null,
  };
}

export type ReceiveResult = { ok: true } | { ok: false; reason: "reused" | "failed" };

/**
 * New stock batch and an "in" movement, written together. Sent again under the same `clientRef` after a lost answer,
 * the delivery is still counted once; with another quantity it is refused (`reused`).
 */
export async function receiveStock(input: { item: string; qty: number; cost: number; batch: string | undefined; clientRef: string }): Promise<ReceiveResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("receive_stock_once", {
    p_item: input.item,
    p_qty: input.qty,
    p_cost: input.cost,
    p_batch: input.batch,
    p_client_ref: input.clientRef,
  });
  if (error) return { ok: false, reason: error.message.includes("client_ref_reused") ? "reused" : "failed" };
  return { ok: true };
}

export type StockOutResult = { ok: true; left: number } | { ok: false; reason: "no_stock" | "not_allowed" | "reused" | "failed" };

/** Takes goods off the shelf (owner or manager; oldest batch first), once per `clientRef`. */
export async function stockOut(input: { item: string; qty: number; reason: string; clientRef: string }): Promise<StockOutResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("wh_stock_out_once", { p_item: input.item, p_qty: input.qty, p_reason: input.reason, p_client_ref: input.clientRef });
  if (error) {
    if (error.message.includes("insufficient_stock")) return { ok: false, reason: "no_stock" };
    if (error.message.includes("not_allowed")) return { ok: false, reason: "not_allowed" };
    if (error.message.includes("client_ref_reused")) return { ok: false, reason: "reused" };
    return { ok: false, reason: "failed" };
  }
  return { ok: true, left: Number(data) };
}

export async function addItem(input: {
  nameEn: string;
  nameAm: string | null;
  nameOm: string | null;
  unit: string;
  price: number;
  cost: number;
  reorderLevel: number;
}): Promise<{ id: string } | "exists" | null> {
  const supabase = await createClient();
  // Sent again after a lost answer it would be there twice. The same name in another unit (a carton, a piece) is another item.
  const same = await supabase.from("items").select("name_en, unit").ilike("name_en", input.nameEn.trim().replace(/[\\%_]/g, "\\$&").replace(/\s+/g, "%")).limit(50);
  if (same.error) return null;
  if (same.data.some((i) => sameName(i.name_en, input.nameEn) && i.unit === input.unit)) return "exists";
  const { data, error } = await supabase
    .from("items")
    .insert({
      name_en: input.nameEn,
      name_am: input.nameAm,
      name_om: input.nameOm,
      unit: input.unit,
      price: input.price,
      cost: input.cost,
      reorder_level: input.reorderLevel,
    })
    .select("id")
    .single();
  return error ? null : { id: data.id };
}

/** Every item's English name (the import's duplicate check). */
export async function listItemNames(): Promise<string[]> {
  const supabase = await createClient();
  const { rows } = await readPages((from, to) => supabase.from("items").select("name_en").order("id").range(from, to), 50_000);
  return rows.map((r) => r.name_en);
}

/**
 * Adds many items in one insert (all or nothing), then books each opening quantity through the
 * core `receive_stock` RPC, one by one. Returns null when the items could not be added; otherwise
 * how many were added and how many opening quantities did not go in (those items exist with 0).
 */
export async function addItems(rows: ItemImportRow[]): Promise<{ added: number; stockFailed: number } | null> {
  if (rows.length === 0) return { added: 0, stockFailed: 0 };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("items")
    .insert(
      rows.map((r) => ({
        name_en: r.nameEn,
        name_am: r.nameAm,
        name_om: r.nameOm,
        unit: r.unit,
        price: r.price,
        cost: r.cost,
        reorder_level: r.reorderLevel,
      })),
    )
    .select("id, name_en");
  if (error) return null;

  const idByName = new Map(data.map((d) => [itemKey(d.name_en), d.id]));
  let stockFailed = 0;
  for (const r of rows) {
    if (r.qty <= 0) continue;
    const id = idByName.get(itemKey(r.nameEn));
    const res = id ? await receiveStock({ item: id, qty: r.qty, cost: r.cost, batch: undefined, clientRef: crypto.randomUUID() }) : { ok: false };
    if (!res.ok) stockFailed += 1;
  }
  return { added: data.length, stockFailed };
}

const PRICE_LIST_CAP = 2000;

/** Every active item with both prices and the quantity on hand, for the printed price list. */
export async function listPriceListItems(locale: Locale): Promise<{ items: ItemRowDTO[]; capped: boolean }> {
  const supabase = await createClient();
  const { rows: items, capped } = await readPages(
    (from, to) =>
      supabase
        .from("items")
        .select("id, name_en, name_am, name_om, unit, price, cost, reorder_level")
        .eq("active", true)
        .order("name_en")
        .order("id")
        .range(from, to),
    PRICE_LIST_CAP,
  );
  if (items.length === 0) return { items: [], capped: false };
  const ids = items.map((i) => i.id);
  const [onHand, wholesale] = await Promise.all([onHandOf(ids), getWholesalePrices(ids)]);
  return {
    items: items.map((row) => ({
      id: row.id,
      name: pickName(row, locale),
      unit: row.unit,
      price: Number(row.price),
      cost: Number(row.cost),
      onHand: Number(onHand.get(row.id) ?? 0),
      reorderLevel: Number(row.reorder_level),
      wholesalePrice: wholesale.get(row.id) ?? null,
    })),
    capped,
  };
}

/** Quantity sold and kept per item over the last 14 days (row-level security keeps it to this business). */
export function soldLastTwoWeeks(now: Date = new Date()): Promise<{ sold: Map<string, number>; capped: boolean }> {
  return soldBetween(new Date(now.getTime() - 14 * 86_400_000).toISOString(), now.toISOString(), 5000);
}

/** Quantity sold and kept per item from one moment up to (not including) another. */
export async function soldBetween(from: string, until: string, cap = 15_000): Promise<{ sold: Map<string, number>; capped: boolean }> {
  const supabase = await createClient();
  const { rows, capped } = await readPages(
    (a, b) =>
      supabase
        .from("sales")
        .select("id, sale_lines(item_id, qty, wh_sale_return_lines(qty))")
        .gte("created_at", from)
        .lt("created_at", until)
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    cap,
  );
  const sold = new Map<string, number>();
  for (const s of rows) for (const l of s.sale_lines) sold.set(l.item_id, (sold.get(l.item_id) ?? 0) + keptQty(l));
  return { sold, capped };
}
