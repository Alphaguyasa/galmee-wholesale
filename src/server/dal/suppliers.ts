import "server-only";
import { readPages } from "@/lib/read-pages";
import { sortSuppliers, supplierError, type SupplierBalance, type SupplierEntry, type SupplierError } from "@/lib/supplier-book";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

/**
 * What the business owes to its suppliers (`wh_suppliers`, `wh_supplier_entries`, `wh_supplier_balances`). The tables are
 * newer than the generated types, and a database without them answers with an error: then the screens stay hidden.
 */
type Result<T> = { data: T | null; error: { message: string } | null };
type Rows<T> = PromiseLike<Result<T[]>> & {
  eq(column: string, value: string): Rows<T>;
  order(column: string): Rows<T>;
  range(from: number, to: number): Rows<T>;
};
type BalanceRow = { supplier_id: string; name: string; phone: string | null; active: boolean; balance: number; next_due: string | null; oldest_open_day: string | null };
type EntryRow = {
  id: string; kind: "bill" | "payment"; amount: number; day: string; due_date: string | null; method: string | null; note: string | null; created_at: string; void_reason: string | null;
};
type SupplierRow = { id: string; name: string; phone: string | null; note: string | null; active: boolean };
type NewSupplier = { name: string; phone: string | null; note: string | null };
type Db = {
  from(table: "wh_supplier_balances"): { select(columns: string): Rows<BalanceRow> };
  from(table: "wh_supplier_entries"): { select(columns: string): Rows<EntryRow> };
  from(table: "wh_suppliers"): {
    select(columns: string): Rows<SupplierRow>;
    insert(row: NewSupplier): { select(columns: "id"): PromiseLike<Result<{ id: string }[]>> };
    update(row: NewSupplier & { active: boolean }): { eq(column: "id", value: string): { select(columns: "id"): PromiseLike<Result<{ id: string }[]>> } };
  };
  rpc(fn: "wh_supplier_entry", args: { p_supplier: string; p_kind: string; p_amount: number; p_client_ref: string; p_day: string; p_due: string | null; p_method: string | null; p_note: string | null }): PromiseLike<Result<string>>;
  rpc(fn: "wh_supplier_void", args: { p_entry: string; p_reason: string }): PromiseLike<Result<string>>;
};
const db = async () => (await createClient()) as unknown as Db;
const BALANCE = "supplier_id, name, phone, active, balance, next_due, oldest_open_day";
const CAP = 5_000;

const toBalance = (r: BalanceRow): SupplierBalance => ({
  id: r.supplier_id, name: r.name, phone: r.phone, active: r.active, balance: Number(r.balance), nextDue: r.next_due, openSince: r.oldest_open_day,
});

/** Owner and managers only: it shows what goods cost and what the business owes. */
export async function mayUseSuppliers(): Promise<boolean> {
  const { profile } = await getSession();
  return profile.role === "owner" || profile.role === "manager";
}

/** Is there a supplier book on this database, for this person? */
export async function hasSupplierBook(): Promise<boolean> {
  if (!(await mayUseSuppliers())) return false;
  const { error } = await (await db()).from("wh_suppliers").select("id").range(0, 0);
  return !error;
}

/** Every supplier with what is owed, first to pay first; null when this database has no supplier book, or for staff. */
export async function listSuppliers(): Promise<SupplierBalance[] | null> {
  if (!(await mayUseSuppliers())) return null;
  const supabase = await db();
  try {
    const { rows } = await readPages((a, b) => supabase.from("wh_supplier_balances").select(BALANCE).order("supplier_id").range(a, b), CAP);
    return sortSuppliers(rows.map(toBalance));
  } catch {
    return null;
  }
}

export type SupplierDTO = SupplierBalance & { note: string | null; entries: SupplierEntry[] };

/** One supplier with its whole book; null when there is none. */
export async function getSupplier(id: string): Promise<SupplierDTO | null> {
  if (!(await mayUseSuppliers())) return null;
  const supabase = await db();
  const [balance, supplier] = await Promise.all([
    supabase.from("wh_supplier_balances").select(BALANCE).eq("supplier_id", id),
    supabase.from("wh_suppliers").select("id, name, phone, note, active").eq("id", id),
  ]);
  if (balance.error || supplier.error || !balance.data?.[0] || !supplier.data?.[0]) return null;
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
    ...toBalance(balance.data[0]),
    note: supplier.data[0].note,
    entries: rows.map((e) => ({
      id: e.id, kind: e.kind, amount: Number(e.amount), day: e.day, createdAt: e.created_at, dueDay: e.due_date, method: e.method, note: e.note, voidReason: e.void_reason,
    })),
  };
}

type Saved = { ok: true; id: string } | { ok: false; error: SupplierError };
const failed = (message: string | undefined): Saved => ({ ok: false, error: supplierError(message ?? "") });

export async function addSupplier(input: NewSupplier): Promise<Saved> {
  const { data, error } = await (await db()).from("wh_suppliers").insert(input).select("id");
  return error || !data?.[0] ? failed(error?.message) : { ok: true, id: data[0].id };
}

export async function editSupplier(id: string, input: NewSupplier & { active: boolean }): Promise<Saved> {
  const { data, error } = await (await db()).from("wh_suppliers").update(input).eq("id", id).select("id");
  return error || data?.length !== 1 ? failed(error?.message) : { ok: true, id };
}

export type NewEntry = { supplier: string; kind: "bill" | "payment"; amount: number; clientRef: string; day: string; due: string | null; method: string | null; note: string | null };

export async function recordSupplierEntry(e: NewEntry): Promise<Saved> {
  const { data, error } = await (await db()).rpc("wh_supplier_entry", {
    p_supplier: e.supplier, p_kind: e.kind, p_amount: e.amount, p_client_ref: e.clientRef, p_day: e.day, p_due: e.kind === "bill" ? e.due : null, p_method: e.kind === "payment" ? e.method : null, p_note: e.note,
  });
  return error || !data ? failed(error?.message) : { ok: true, id: data };
}

export async function strikeOutSupplierEntry(entry: string, reason: string): Promise<Saved> {
  const { data, error } = await (await db()).rpc("wh_supplier_void", { p_entry: entry, p_reason: reason });
  return error || !data ? failed(error?.message) : { ok: true, id: data };
}
