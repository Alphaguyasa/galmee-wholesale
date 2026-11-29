import "server-only";
import { printedReceiptNo, type ReceiptKind } from "@/lib/receipt";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * The receipt number for a credit sale or a repayment of the caller's business. The first
 * view draws the next number of its series; later views get the same one back. If the
 * database cannot give one (offline server, old record of another kind), the short id is
 * printed instead so the receipt still opens.
 */
export async function receiptNumber(supabase: Client, kind: ReceiptKind, id: string): Promise<string> {
  const { data, error } = await supabase.rpc("wh_receipt_no", { p_kind: kind, p_id: id });
  return printedReceiptNo(kind, id, error ? null : data);
}
