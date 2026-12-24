import "server-only";
import { canResetDemo, demoResetOutcome, type DemoResetResult } from "@/lib/demo";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/**
 * Puts the demo business back to its scripted demo state through wh_demo_reset (owner of "Galmee Wholesale Demo"
 * only; the database refuses every other business).
 */
export async function resetDemoBusiness(): Promise<DemoResetResult> {
  const session = await getSession();
  if (!canResetDemo(session.tenant.name, session.profile.role)) return "not_allowed";
  const supabase = await createClient();
  const { error } = await supabase.rpc("wh_demo_reset");
  return demoResetOutcome(error);
}
