import "server-only";
import { cache } from "react";
import { readByIds } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

/**
 * Wholesale prices and wholesale buyers (wh_item_prices, wh_wholesale_customers). Everything reads and writes
 * through RLS: other shops' rows are invisible, and only an owner or a manager can change them.
 */

export async function getWholesalePrices(itemIds: string[]): Promise<Map<string, number>> {
  if (itemIds.length === 0) return new Map();
  const supabase = await createClient();
  const rows = await readByIds(itemIds, (some, from, to) =>
    supabase.from("wh_item_prices").select("item_id, wholesale_price").in("item_id", some).order("item_id").range(from, to),
  );
  return new Map(rows.map((r) => [r.item_id, Number(r.wholesale_price)]));
}

export async function isWholesaleCustomer(customerId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("wh_wholesale_customers").select("customer_id").eq("customer_id", customerId).maybeSingle();
  if (error) throw new Error("wholesale_customer_load_failed");
  return Boolean(data);
}

/** Sets (or with null, removes) an item's wholesale price. */
export async function setItemWholesalePrice(itemId: string, price: number | null): Promise<boolean> {
  const supabase = await createClient();
  if (price === null) {
    const { error } = await supabase.from("wh_item_prices").delete().eq("item_id", itemId);
    return !error;
  }
  const { data: existing, error: readError } = await supabase.from("wh_item_prices").select("item_id").eq("item_id", itemId).maybeSingle();
  if (readError) return false;
  const { error } = existing
    ? await supabase.from("wh_item_prices").update({ wholesale_price: price }).eq("item_id", itemId)
    : await supabase.from("wh_item_prices").insert({ item_id: itemId, wholesale_price: price });
  return !error;
}

/** Marks a customer as buying at the wholesale price, or back to retail. */
export async function setWholesaleCustomer(customerId: string, on: boolean): Promise<boolean> {
  const supabase = await createClient();
  if (!on) {
    const { error } = await supabase.from("wh_wholesale_customers").delete().eq("customer_id", customerId);
    return !error;
  }
  if (await isWholesaleCustomer(customerId)) return true;
  const { error } = await supabase.from("wh_wholesale_customers").insert({ customer_id: customerId });
  return !error;
}

/**
 * Whether staff may sell to a wholesale buyer at the wholesale price. `wh_staff_sells_wholesale` is newer than the
 * generated types; a database without it answers with an error and refuses such a sale, so staff stay at retail.
 */
export const staffSellsWholesale = cache(async (): Promise<boolean> => {
  const supabase = (await createClient()) as unknown as { rpc(fn: "wh_staff_sells_wholesale"): PromiseLike<{ data: unknown; error: unknown }> };
  const { data, error } = await supabase.rpc("wh_staff_sells_wholesale");
  return !error && data === true;
});
