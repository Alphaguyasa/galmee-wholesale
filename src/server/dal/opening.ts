import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { QuickAddEntry, QuickAddSaveResult } from "@/lib/galmee/quick-add";
import { sameName } from "@/lib/same-name";
import { getSession } from "./session";

/**
 * Typed opening balances (what a shop already owed in the old notebook), through wh_add_opening_balance:
 * finds the shop by phone, else by exact name, or creates it, and adds one opening debt, once per client_ref.
 */
export function canEnterOpening(role: string): boolean {
  return role === "owner" || role === "manager";
}

export async function addOpeningBalance(entry: QuickAddEntry, clientRef: string): Promise<QuickAddSaveResult> {
  const session = await getSession();
  if (!canEnterOpening(session.profile.role)) return { ok: false, code: "not_allowed" };
  const supabase = await createClient();
  if (entry.phone) {
    // The database takes whoever has this phone: the old debt would stand on another shop.
    const { data, error: failed } = await supabase.from("customers").select("name").in("phone", [`0${entry.phone.slice(3)}`, `+${entry.phone}`, entry.phone]).order("created_at").limit(20);
    if (failed) return { ok: false, code: "generic" };
    if (data.length > 0 && !data.some((c) => sameName(c.name, entry.name))) return { ok: false, code: "phone_of_other", who: data[0].name };
  }
  const { error } = await supabase.rpc("wh_add_opening_balance", {
    p_name: entry.name,
    p_phone: entry.phone ?? "",
    p_amount_santim: entry.amountSantim,
    p_client_ref: clientRef,
  });
  if (!error) return { ok: true };
  if (error.message?.includes("duplicate_name")) return { ok: false, code: "duplicate_name" };
  if (error.code === "42501" || error.message?.includes("not_allowed")) return { ok: false, code: "not_allowed" };
  return { ok: false, code: "generic" };
}
