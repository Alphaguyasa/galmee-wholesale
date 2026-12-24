import "server-only";
import { describeMovement, priceChanges, type MovementKind } from "@/lib/item-book";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";
import { getWholesalePrices } from "./wholesale-prices";

export type BatchDTO = { id: string; batchNo: string | null; qty: number; cost: number; receivedAt: string };
export type ItemBookDTO = {
  id: string;
  nameEn: string;
  nameAm: string | null;
  nameOm: string | null;
  unit: string;
  price: number;
  cost: number;
  /** Cost of the newest delivery, else the cost typed on the item. */
  latestCost: number;
  reorderLevel: number;
  wholesalePrice: number | null;
  active: boolean;
  onHand: number;
  /** Deliveries that still have goods, in the order they are sold. */
  batches: BatchDTO[];
};

export async function getItemBook(id: string): Promise<ItemBookDTO | null> {
  await getSession();
  const supabase = await createClient();
  const [item, batches, newest, wholesale] = await Promise.all([
    supabase.from("items").select("id, name_en, name_am, name_om, unit, price, cost, reorder_level, active").eq("id", id).maybeSingle(),
    supabase
      .from("stock_batches")
      .select("id, batch_no, qty, cost, received_at")
      .eq("item_id", id)
      .gt("qty", 0)
      .order("expiry_date", { ascending: true, nullsFirst: false })
      .order("received_at")
      .limit(500),
    supabase.from("stock_batches").select("cost").eq("item_id", id).gt("cost", 0).order("received_at", { ascending: false }).limit(1),
    getWholesalePrices([id]),
  ]);
  if (item.error || batches.error || newest.error) throw new Error("item_load_failed");
  const i = item.data;
  if (!i) return null;
  const list = batches.data.map((b) => ({ id: b.id, batchNo: b.batch_no, qty: Number(b.qty), cost: Number(b.cost), receivedAt: b.received_at }));
  return {
    id: i.id,
    nameEn: i.name_en,
    nameAm: i.name_am,
    nameOm: i.name_om,
    unit: i.unit,
    price: Number(i.price),
    cost: Number(i.cost),
    latestCost: Number(newest.data[0]?.cost ?? i.cost),
    reorderLevel: Number(i.reorder_level),
    wholesalePrice: wholesale.get(id) ?? null,
    active: i.active,
    onHand: Math.round(list.reduce((s, b) => s + b.qty, 0) * 1000) / 1000,
    batches: list,
  };
}

async function memberNames(): Promise<Map<string, string>> {
  const supabase = await createClient();
  // read-ok: only the names beside the figures; a line without one stays right.
  const { data } = await supabase.from("profiles").select("user_id, full_name");
  return new Map((data ?? []).map((p) => [p.user_id, p.full_name]));
}

export type MovementDTO = {
  id: string;
  at: string;
  kind: MovementKind;
  change: number;
  by: string | null;
  /** For a sale to a shop: who bought, and the receipt. */
  sale: { id: string; customerId: string | null; customerName: string } | null;
};
export const MOVEMENT_LIMIT = 30;

export async function listItemMovements(itemId: string): Promise<MovementDTO[]> {
  await getSession();
  const supabase = await createClient();
  const [{ data, error }, names] = await Promise.all([
    supabase
      .from("stock_movements")
      .select("id, type, qty, reason, ref_table, ref_id, user_id, created_at")
      .eq("item_id", itemId)
      .order("created_at", { ascending: false })
      .limit(MOVEMENT_LIMIT),
    memberNames(),
  ]);
  if (error) throw new Error("item_movements_failed");
  const saleIds = [...new Set(data.flatMap((m) => (m.ref_table === "sales" && m.ref_id ? [m.ref_id] : [])))];
  const sales = saleIds.length ? await supabase.from("sales").select("id, customer_id, customers(name)").in("id", saleIds) : { data: [], error: null };
  // read-ok: the movement is listed with or without its receipt.
  const saleById = new Map((sales.data ?? []).map((s) => [s.id, s]));
  return data.map((m) => {
    const s = m.ref_id ? saleById.get(m.ref_id) : undefined;
    return {
      id: m.id,
      at: m.created_at,
      ...describeMovement({ type: m.type, qty: Number(m.qty), reason: m.reason }),
      by: (m.user_id && names.get(m.user_id)) || null,
      sale: s ? { id: s.id, customerId: s.customer_id, customerName: s.customers?.name ?? "" } : null,
    };
  });
}

export type PriceChangeDTO = { at: string; from: number; to: number; by: string | null };

/** Selling-price changes from the change log; the database lets only owners and managers read it. */
export async function listPriceChanges(itemId: string): Promise<PriceChangeDTO[]> {
  const { profile } = await getSession();
  if (profile.role === "staff") return [];
  const supabase = await createClient();
  const [{ data, error }, names] = await Promise.all([
    supabase
      .from("audit_log")
      .select("created_at, user_id, before, after")
      .eq("table_name", "items")
      .eq("row_id", itemId)
      .eq("action", "UPDATE")
      .order("created_at", { ascending: false })
      .limit(100),
    memberNames(),
  ]);
  if (error) return [];
  return priceChanges(data)
    .slice(0, 10)
    .map((c) => ({ at: c.at, from: c.from, to: c.to, by: (c.userId && names.get(c.userId)) || null }));
}

/** Quantity still on the books, or null when it could not be read (then nothing that depends on it is allowed). */
async function onHandNow(itemId: string): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("item_stock").select("qty_on_hand").eq("item_id", itemId).maybeSingle();
  return error ? null : Number(data?.qty_on_hand ?? 0);
}

export type ItemChange = {
  id: string;
  nameEn: string;
  nameAm: string | null;
  nameOm: string | null;
  unit: string;
  price: number;
  cost: number;
  reorderLevel: number;
};

/**
 * Changes an item. The unit is fixed while there is stock: 40 cartons must not become 40 pieces.
 * Past sales keep the prices they were made at.
 */
export async function updateItem(input: ItemChange): Promise<"ok" | "unit_locked" | "failed"> {
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase.from("items").select("unit").eq("id", input.id).maybeSingle();
  if (readError || !current) return "failed";
  if (current.unit !== input.unit) {
    const left = await onHandNow(input.id);
    if (left === null) return "failed";
    if (left > 0) return "unit_locked";
  }
  const { data, error } = await supabase
    .from("items")
    .update({
      name_en: input.nameEn,
      name_am: input.nameAm,
      name_om: input.nameOm,
      unit: input.unit,
      price: input.price,
      cost: input.cost,
      reorder_level: input.reorderLevel,
    })
    .eq("id", input.id)
    .select("id")
    .maybeSingle();
  return error || !data ? "failed" : "ok";
}

/** Hides an item no longer sold, or shows it again. Refused while goods are left, so no money leaves the books unseen. */
export async function setItemActive(itemId: string, active: boolean): Promise<"ok" | "has_stock" | "failed"> {
  if (!active) {
    const left = await onHandNow(itemId);
    if (left === null) return "failed";
    if (left > 0) return "has_stock";
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("items").update({ active }).eq("id", itemId).select("id").maybeSingle();
  return error || !data ? "failed" : "ok";
}

export async function listHiddenItems(): Promise<{ id: string; nameEn: string; nameAm: string | null; nameOm: string | null }[]> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.from("items").select("id, name_en, name_am, name_om").eq("active", false).order("name_en").limit(500);
  if (error) throw new Error("items_load_failed");
  return data.map((i) => ({ id: i.id, nameEn: i.name_en, nameAm: i.name_am, nameOm: i.name_om }));
}

/** Sets a delivery to what is really there. Refused when the number moved since the screen was opened (a sale went out). */
export async function correctBatch(input: { item: string; batch: string; book: number; found: number }): Promise<"ok" | "changed" | "failed"> {
  const supabase = await createClient();
  const { data, error: readError } = await supabase.from("stock_batches").select("qty").eq("id", input.batch).eq("item_id", input.item).maybeSingle();
  if (readError) return "failed";
  if (!data || Number(data.qty) !== input.book) return "changed";
  const { error } = await supabase.rpc("adjust_stock", { p_batch: input.batch, p_new_qty: input.found, p_reason: "count" });
  return error ? "failed" : "ok";
}
