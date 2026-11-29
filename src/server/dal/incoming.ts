import "server-only";
import { toIncomingRows, type IncomingRow } from "@/lib/incoming";
import { createClient } from "@/lib/supabase/server";

export type IncomingDTO = IncomingRow & {
  sale: { id: string; customerId: string; customerName: string; outstanding: number; createdAt: string } | null;
};

/**
 * Open incoming payments (telebirr, CBE Birr, bank...) and how each fits the open credit
 * sales. Read only: RLS shows them to owners and managers of this business only.
 */
export async function listIncoming(): Promise<IncomingDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("payment_match_queue")
    .select(
      "event_id, channel, amount_santim, occurred_at, provider_txn_id, counterparty_name, counterparty_phone, match_state, candidates, matched_sale_id",
    )
    .order("occurred_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("incoming_load_failed");
  const rows = toIncomingRows(data);

  const saleIds = [...new Set(rows.flatMap((r) => (r.matchedSaleId ? [r.matchedSaleId] : [])))];
  const { data: sales, error: salesError } = saleIds.length
    ? await supabase.from("sales").select("id, customer_id, total, paid, created_at, customers(name)").in("id", saleIds)
    : { data: [], error: null };
  if (salesError) throw new Error("incoming_load_failed");
  const byId = new Map(sales.map((s) => [s.id, s]));

  return rows.map((r) => {
    const s = r.matchedSaleId ? byId.get(r.matchedSaleId) : undefined;
    return {
      ...r,
      sale:
        s && s.customer_id && s.customers
          ? {
              id: s.id,
              customerId: s.customer_id,
              customerName: s.customers.name,
              outstanding: Math.round((s.total - s.paid) * 100) / 100,
              createdAt: s.created_at,
            }
          : null,
    };
  });
}
