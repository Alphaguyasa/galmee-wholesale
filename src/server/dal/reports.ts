import "server-only";
import { createClient } from "@/lib/supabase/server";
import { CASH_METHODS, summariseDailyCash, type CashMethod, type DailyCashDTO } from "@/lib/daily-cash";
import { getSession } from "./session";
import { addisDayBounds, collectionsByStaff, type CollectionPayment, type StaffCollectionRow } from "@/lib/staff-collections";

/** One Addis Ababa day's money by payment method. `day` is a Gregorian 'YYYY-MM-DD'. */
export async function getDailyCash(day: string): Promise<DailyCashDTO> {
  await getSession();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("wh_daily_cash", { p_day: day });
  if (error) throw new Error("daily_cash_failed");
  return summariseDailyCash(
    day,
    data.filter((r) => (CASH_METHODS as readonly string[]).includes(r.method)).map((r) => ({
      method: r.method as CashMethod,
      salesCount: Number(r.sales_count),
      salesTotal: Number(r.sales_total),
      salesCollected: Number(r.sales_collected),
      repayments: Number(r.repayments),
      repaymentCount: Number(r.repayment_count),
      creditGiven: Number(r.credit_given),
    })),
  );
}

const PAGE = 1000;
const MAX_PAGES = 20;

/**
 * Money taken in on one Addis Ababa day, per member who recorded it. Owners and
 * managers see everyone; a staff member sees only their own line (what they
 * should hand over). Names come from profiles of the same business.
 */
export async function getStaffCollections(day: string): Promise<StaffCollectionRow[]> {
  const session = await getSession();
  const onlyMine = session.profile.role !== "owner" && session.profile.role !== "manager";
  const supabase = await createClient();
  const { from, to } = addisDayBounds(day);

  const payments: CollectionPayment[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    let query = supabase
      .from("payments")
      .select("id, user_id, amount, method, ref_table, customer_id")
      .gte("created_at", from)
      .lt("created_at", to);
    if (onlyMine) query = query.eq("user_id", session.userId);
    const { data, error } = await query.order("id").range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error("staff_collections_failed");
    for (const p of data) {
      payments.push({ userId: p.user_id, amount: Number(p.amount), method: p.method, refTable: p.ref_table, customerId: p.customer_id });
    }
    if (data.length < PAGE) break;
  }

  // read-ok: only the names beside the figures; a line without one stays right.
  const { data: people } = await supabase.from("profiles").select("user_id, full_name");
  const names = new Map((people ?? []).map((p) => [p.user_id, p.full_name]));
  return collectionsByStaff(payments, names);
}
