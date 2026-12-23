import "server-only";
import { statementMarks, VOID_COLUMNS, voidProblem, type StatementMark, type VoidResult, type VoidRow } from "@/lib/galmee/repayment-void";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/**
 * Repayments taken back (core table `repayment_voids`). It is newer than the generated types, and a database without it
 * answers with an error: then the statement stays as it was and nothing can be taken back.
 */
type Answer<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type Db = {
  rpc(fn: "repayment_void", args: { p_payment: string; p_reason: string }): Answer<string>;
  from(table: "repayment_voids"): { select(columns: string): { eq(column: string, value: string): { order(column: string): { range(a: number, b: number): Answer<VoidRow[]> } } } };
};
const db = async () => (await createClient()) as unknown as Db;

/** What each line of one customer's credit book is, by its id; null when repayments cannot be taken back on this database. */
export async function getStatementMarks(customerId: string): Promise<Map<string, StatementMark> | null> {
  await getSession();
  const [supabase, extra] = await Promise.all([createClient(), db()]);
  try {
    const [refs, voids] = await Promise.all([
      readPages(
        (a, b) => supabase.from("credit_ledger").select("id, ref_table, ref_id").eq("customer_id", customerId).in("ref_table", ["payments", "repayment_voids"]).order("id").range(a, b),
        10_000,
      ),
      readPages((a, b) => extra.from("repayment_voids").select(VOID_COLUMNS).eq("customer_id", customerId).order("id").range(a, b), 10_000),
    ]);
    return statementMarks(refs.rows, voids.rows);
  } catch {
    return null;
  }
}

/** How a repayment stands: `available` is false when repayments cannot be taken back on this database. */
export async function getRepaymentVoid(paymentId: string): Promise<{ available: boolean; taken: { reason: string; by: string | null; at: string } | null }> {
  await getSession();
  const { data, error } = await (await db()).from("repayment_voids").select(VOID_COLUMNS).eq("payment_id", paymentId).order("id").range(0, 0);
  if (error || !data) return { available: false, taken: null };
  return { available: true, taken: data[0] ? { reason: data[0].reason, by: data[0].created_by_name, at: data[0].created_at } : null };
}

export async function voidRepayment(paymentId: string, reason: string): Promise<VoidResult> {
  const { error } = await (await db()).rpc("repayment_void", { p_payment: paymentId, p_reason: reason });
  return error ? { ok: false, problem: voidProblem(error.message) } : { ok: true };
}
