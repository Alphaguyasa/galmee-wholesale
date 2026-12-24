import "server-only";
import { readPages } from "@/lib/read-pages";
import type { Database } from "@/lib/supabase/database.types";
import { sortSuppliers, supplierError, type SupplierBalance, type SupplierEntry, type SupplierError } from "@/lib/supplier-book";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/** What the business owes to its suppliers (`wh_suppliers`, `wh_supplier_entries`, `wh_supplier_balances`). */
type BalanceRow = Pick<Database["public"]["Views"]["wh_supplier_balances"]["Row"], "supplier_id" | "name" | "phone" | "active" | "balance" | "next_due" | "oldest_open_day">;
type NewSupplier = { name: string; phone: string | null; note: string | null };
const BALANCE = "supplier_id, name, phone, active, balance, next_due, oldest_open_day";
const CAP = 5_000;

const toBalance = (r: BalanceRow): SupplierBalance => ({
  // The view always has these; its types only cannot say so.
  id: r.supplier_id ?? "", name: r.name ?? "", phone: r.phone, active: r.active ?? false, balance: Number(r.balance), nextDue: r.next_due, openSince: r.oldest_open_day,
});

/** Owner and managers only: it shows what goods cost and what the business owes. */
export async function mayUseSuppliers(): Promise<boolean> {
  const { profile } = await getSession();
  return profile.role === "owner" || profile.role === "manager";
}

/** Every supplier with what is owed, first to pay first; null for staff. */
export async function listSuppliers(): Promise<SupplierBalance[] | null> {
  if (!(await mayUseSuppliers())) return null;
  const supabase = await createClient();
  const { rows } = await readPages((a, b) => supabase.from("wh_supplier_balances").select(BALANCE).order("supplier_id").range(a, b), CAP);
  return sortSuppliers(rows.map(toBalance));
}

/** Paid to suppliers in cash on these days: it left the business, but not necessarily the drawer of the shop. */
export async function supplierCashPaid(from: string, to: string): Promise<number> {
  if (!(await mayUseSuppliers())) return 0;
  const supabase = await createClient();
  const { rows } = await readPages(
    (a, b) => supabase.from("wh_supplier_entries").select("id, amount").eq("kind", "payment").eq("method", "cash").is("void_reason", null).gte("day", from).lte("day", to).order("id").range(a, b),
    CAP,
  );
  return Math.round(rows.reduce((sum, r) => sum + Number(r.amount) * 100, 0)) / 100;
}

export type SupplierDTO = SupplierBalance & { note: string | null; entries: SupplierEntry[] };

/** One supplier with its whole book; null when there is none. */
export async function getSupplier(id: string): Promise<SupplierDTO | null> {
  if (!(await mayUseSuppliers())) return null;
  const supabase = await createClient();
  const [balance, supplier] = await Promise.all([
    supabase.from("wh_supplier_balances").select(BALANCE).eq("supplier_id", id).maybeSingle(),
    supabase.from("wh_suppliers").select("id, name, phone, note, active").eq("id", id).maybeSingle(),
  ]);
  if (balance.error || supplier.error) throw new Error("supplier_failed");
  if (!balance.data || !supplier.data) return null;
  const { rows } = await readPages(
    (a, b) =>
      supabase
        .from("wh_supplier_entries")
        .select("id, kind, amount, day, due_date, method, note, created_at, void_reason")
        .eq("supplier_id", id)
        .order("day")
        .order("created_at")
        .order("id")
        .range(a, b),
    CAP,
  );
  return {
    ...toBalance(balance.data),
    note: supplier.data.note,
    entries: rows.map((e) => ({
      id: e.id, kind: e.kind === "payment" ? "payment" : "bill", amount: Number(e.amount), day: e.day, createdAt: e.created_at, dueDay: e.due_date, method: e.method, note: e.note, voidReason: e.void_reason,
    })),
  };
}

type Saved = { ok: true; id: string } | { ok: false; error: SupplierError };
const failed = (message: string | undefined): Saved => ({ ok: false, error: supplierError(message ?? "") });

export async function addSupplier(input: NewSupplier): Promise<Saved> {
  const { data, error } = await (await createClient()).from("wh_suppliers").insert(input).select("id");
  return error || !data?.[0] ? failed(error?.message) : { ok: true, id: data[0].id };
}

export async function editSupplier(id: string, input: NewSupplier & { active: boolean }): Promise<Saved> {
  const { data, error } = await (await createClient()).from("wh_suppliers").update(input).eq("id", id).select("id");
  return error || data?.length !== 1 ? failed(error?.message) : { ok: true, id };
}

export type NewEntry = { supplier: string; kind: "bill" | "payment"; amount: number; clientRef: string; day: string; due: string | null; method: PayMethod | null; note: string | null };
type PayMethod = Database["public"]["Enums"]["pay_method"];

export async function recordSupplierEntry(e: NewEntry): Promise<Saved> {
  const { data, error } = await (await createClient()).rpc("wh_supplier_entry", {
    p_supplier: e.supplier, p_kind: e.kind, p_amount: e.amount, p_client_ref: e.clientRef, p_day: e.day, p_due: (e.kind === "bill" && e.due) || undefined, p_method: (e.kind === "payment" && e.method) || undefined, p_note: e.note ?? undefined,
  });
  return error || !data ? failed(error?.message) : { ok: true, id: data };
}

export async function strikeOutSupplierEntry(entry: string, reason: string): Promise<Saved> {
  const { data, error } = await (await createClient()).rpc("wh_supplier_void", { p_entry: entry, p_reason: reason });
  return error || !data ? failed(error?.message) : { ok: true, id: data };
}
