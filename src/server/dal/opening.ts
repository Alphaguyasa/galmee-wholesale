import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { QuickAddEntry, QuickAddSaveResult } from "@/lib/galmee/quick-add";
import { getSession } from "./session";

/**
 * Typed opening balances (what a shop already owed in the old notebook), through wh_add_opening_balance:
 * finds the shop by phone, else by exact name, or creates it, and adds one opening debt, once per client_ref.
 * Before that function exists in the database the screen says so and nothing is sent.
 */
const MISSING = new Set(["42P01", "PGRST205", "PGRST202", "42883"]);

export function canEnterOpening(role: string): boolean {
  return role === "owner" || role === "manager";
}

/** True once the opening-balance table is in the database (read through RLS; nothing else is touched). */
export async function openingBalancesReady(): Promise<boolean> {
  // wh_opening_balances is newer than the generated types.
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { error } = await supabase.from("wh_opening_balances").select("id").limit(1);
  if (!error) return true;
  if (MISSING.has(error.code)) return false;
  throw new Error("opening_check_failed");
}

export async function addOpeningBalance(entry: QuickAddEntry, clientRef: string): Promise<QuickAddSaveResult> {
  const session = await getSession();
  if (!canEnterOpening(session.profile.role)) return { ok: false, code: "not_allowed" };
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { error } = await supabase.rpc("wh_add_opening_balance", {
    p_name: entry.name,
    p_phone: entry.phone,
    p_amount_santim: entry.amountSantim,
    p_client_ref: clientRef,
  });
  if (!error) return { ok: true };
  if (error.message?.includes("duplicate_name")) return { ok: false, code: "duplicate_name" };
  if (error.code === "42501" || error.message?.includes("not_allowed")) return { ok: false, code: "not_allowed" };
  return { ok: false, code: "generic" };
}
