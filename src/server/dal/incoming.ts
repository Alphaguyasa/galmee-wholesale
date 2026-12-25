import "server-only";
import { incomingError, toIncomingRows, withoutTaken, type IncomingError, type IncomingRow } from "@/lib/incoming";
import { createClient } from "@/lib/supabase/server";

export type IncomingDTO = IncomingRow & {
  sale: { id: string; customerId: string; customerName: string; outstanding: number; createdAt: string } | null;
};

type Failure = { message: string } | null;

export type ConfirmedDTO = { eventId: string; saleId: string; at: string; amount: number; method: string; customerId: string | null; customerName: string; struckOut: boolean };

/** Payments written on the customer's account from here that still stand, newest first. */
async function listConfirmed(): Promise<ConfirmedDTO[]> {
  const { data, error } = await (await createClient())
    .from("wh_incoming_confirms").select("event_id, sale_id, confirmed_at, payments(amount, method, ref_table, customer_id, customers(name))").is("undone_at", null).order("confirmed_at", { ascending: false }).limit(500);
  if (error) throw new Error("incoming_load_failed");
  return data.map((c) => ({
    eventId: c.event_id, saleId: c.sale_id, at: c.confirmed_at, amount: Number(c.payments?.amount ?? 0), method: c.payments?.method ?? "other",
    customerId: c.payments?.customer_id ?? null, customerName: c.payments?.customers?.name ?? "", struckOut: c.payments?.ref_table === "repayment_voids",
  }));
}

type Done = { ok: true } | { ok: false; error: IncomingError };
const done = (error: Failure): Done => (error ? { ok: false, error: incomingError(error.message) } : { ok: true });

export async function confirmIncoming(event: string): Promise<Done> {
  return done((await (await createClient()).rpc("wh_confirm_incoming", { p_event: event })).error);
}

export async function undoIncoming(event: string, reason: string): Promise<Done> {
  return done((await (await createClient()).rpc("wh_undo_incoming", { p_event: event, p_reason: reason })).error);
}

/**
 * Open incoming payments (telebirr, CBE Birr, bank...) and how each fits the open credit
 * sales. RLS shows them to owners and managers of this business only.
 */
export async function listIncoming(): Promise<{ rows: IncomingDTO[]; confirmed: ConfirmedDTO[] }> {
  const supabase = await createClient();
  const confirmed = await listConfirmed();
  const { data, error } = await supabase
    .from("payment_match_queue")
    .select(
      "event_id, channel, amount_santim, occurred_at, provider_txn_id, counterparty_name, counterparty_phone, match_state, candidates, matched_sale_id",
    )
    .order("occurred_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("incoming_load_failed");
  const rows = withoutTaken(toIncomingRows(data), new Set(confirmed.map((c) => c.saleId)));

  const saleIds = [...new Set(rows.flatMap((r) => (r.matchedSaleId ? [r.matchedSaleId] : [])))];
  const { data: sales, error: salesError } = saleIds.length
    ? await supabase.from("sales").select("id, customer_id, total, paid, created_at, customers(name)").in("id", saleIds)
    : { data: [], error: null };
  if (salesError) throw new Error("incoming_load_failed");
  const byId = new Map(sales.map((s) => [s.id, s]));

  const open = rows.map((r) => {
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
  return { rows: open, confirmed };
}
