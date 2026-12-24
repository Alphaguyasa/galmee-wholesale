import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { QuickAddEntry, QuickAddSaveResult } from "@/lib/galmee/quick-add";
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
