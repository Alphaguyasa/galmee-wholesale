import "server-only";
import { statementMarks, VOID_COLUMNS, voidProblem, type StatementMark, type VoidResult } from "@/lib/galmee/repayment-void";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** What each line of one customer's credit book is, by its id. A failed read throws: a repayment taken back must never count as paid. */
export async function getStatementMarks(customerId: string): Promise<Map<string, StatementMark>> {
  await getSession();
  const supabase = await createClient();
  const [refs, voids] = await Promise.all([
    readPages(
      (a, b) => supabase.from("credit_ledger").select("id, ref_table, ref_id").eq("customer_id", customerId).in("ref_table", ["payments", "repayment_voids"]).order("id").range(a, b),
      10_000,
    ),
    readPages((a, b) => supabase.from("repayment_voids").select(VOID_COLUMNS).eq("customer_id", customerId).order("id").range(a, b), 10_000),
  ]);
  return statementMarks(refs.rows, voids.rows);
}

/** When, why and by whom a repayment was taken back; null when it still counts. */
export async function getRepaymentVoid(paymentId: string): Promise<{ reason: string; by: string | null; at: string } | null> {
  await getSession();
  const { data, error } = await (await createClient()).from("repayment_voids").select(VOID_COLUMNS).eq("payment_id", paymentId).maybeSingle();
  if (error) throw new Error("repayment_void_failed");
  return data ? { reason: data.reason, by: data.created_by_name, at: data.created_at } : null;
}

export async function voidRepayment(paymentId: string, reason: string): Promise<VoidResult> {
  const { error } = await (await createClient()).rpc("repayment_void", { p_payment: paymentId, p_reason: reason });
  return error ? { ok: false, problem: voidProblem(error.message) } : { ok: true };
}
