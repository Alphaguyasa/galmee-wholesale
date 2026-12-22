import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { returnErrorCode, type DayReturnRow, type ReturnErrorCode, type ReturnMethod } from "@/lib/sale-return";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "./session";

// Not in the generated types until the returns tables are on the live database.
const untyped = async () => (await createClient()) as unknown as SupabaseClient;
/** The data API's "no such table" and "no such function": the database part is not there yet, so nothing is shown. */
const MISSING = new Set(["PGRST205", "PGRST202", "PGRST200", "42P01", "42883"]);

export type SaleReturnDTO = { id: string; at: string; reason: string; total: number; offDebt: number; moneyBack: number; method: string | null; by: string; restocked: boolean; lines: { lineId: string; qty: number }[] };
export type SaleReturnsDTO = { returns: SaleReturnDTO[]; returnedByLine: Map<string, number>; offDebt: number };

/** The returns of one sale, newest first. Null while returns are not available on this database. */
export async function getSaleReturns(saleId: string): Promise<SaleReturnsDTO | null> {
  await getSession();
  const supabase = await untyped();
  const { data, error } = await supabase
    .from("wh_sale_returns")
    .select("id, created_at, created_by, reason, total, off_debt, money_back, method, wh_sale_return_lines(sale_line_id, qty, restocked)")
    .eq("sale_id", saleId)
    .order("created_at", { ascending: false });
  if (error) {
    if (MISSING.has(error.code)) return null;
    throw new Error("sale_returns_failed");
  }
  type Row = { id: string; created_at: string; created_by: string; reason: string; total: number; off_debt: number; money_back: number; method: string | null; wh_sale_return_lines: { sale_line_id: string; qty: number; restocked: boolean }[] };
  const rows = data as unknown as Row[];
  const people = new Map<string, string>();
  if (rows.length > 0) {
    const found = await supabase.from("profiles").select("user_id, full_name").in("user_id", [...new Set(rows.map((r) => r.created_by))]);
    for (const p of found.data ?? []) people.set(p.user_id, p.full_name);
  }
  const returnedByLine = new Map<string, number>();
  for (const l of rows.flatMap((r) => r.wh_sale_return_lines)) returnedByLine.set(l.sale_line_id, (returnedByLine.get(l.sale_line_id) ?? 0) + Number(l.qty));
  return {
    returns: rows.map((r) => ({
      id: r.id, at: r.created_at, reason: r.reason, total: Number(r.total), offDebt: Number(r.off_debt), moneyBack: Number(r.money_back), method: r.method,
      by: people.get(r.created_by) ?? "", restocked: r.wh_sale_return_lines.some((l) => l.restocked),
      lines: r.wh_sale_return_lines.map((l) => ({ lineId: l.sale_line_id, qty: Number(l.qty) })),
    })),
    returnedByLine,
    offDebt: rows.reduce((s, r) => s + Number(r.off_debt), 0),
  };
}

/** What was given back per day, method and person (at most 400 days). Empty while returns are not available. */
export async function getReturnsByDay(from: string, to: string): Promise<DayReturnRow[]> {
  await getSession();
  const { data, error } = await (await untyped()).rpc("wh_returns_by_day", { p_from: from, p_to: to });
  if (error) {
    if (MISSING.has(error.code)) return [];
    throw new Error("returns_by_day_failed");
  }
  type Row = { day: string; method: string | null; staff_id: string | null; staff_name: string; returns_count: number; returned: number; off_debt: number; money_back: number };
  return ((data ?? []) as Row[]).map((r) => ({
    day: r.day, method: r.method, staffId: r.staff_id, staffName: r.staff_name, count: Number(r.returns_count), returned: Number(r.returned), offDebt: Number(r.off_debt), moneyBack: Number(r.money_back),
  }));
}

const ready = async (): Promise<boolean> => {
  const { error } = await (await untyped()).from("wh_sale_returns").select("id").limit(1);
  return !error;
};
/** Whether returns can be recorded on this database, for the screens and downloads that list them. */
export async function returnsAvailable(): Promise<boolean> {
  await getSession();
  return ready();
}

export type PeriodReturnDTO = { id: string; saleId: string; at: string; customerId: string | null; reason: string; total: number; offDebt: number; moneyBack: number; method: string | null; lines: { itemId: string; qty: number; price: number }[] };
type PeriodRow = { id: string; sale_id: string; created_at: string; customer_id: string | null; reason: string; total: number; off_debt: number; money_back: number; method: string | null; wh_sale_return_lines: { item_id: string; qty: number; price: number }[] };
const PERIOD_COLUMNS = "id, sale_id, created_at, customer_id, reason, total, off_debt, money_back, method, wh_sale_return_lines(item_id, qty, price)";
const CAP = 40_000;
type PageAnswer = PromiseLike<{ data: unknown[] | null; error: { code: string; message: string } | null }>;

async function readReturns(page: (a: number, b: number) => PageAnswer): Promise<PeriodReturnDTO[]> {
  const { rows, capped } = await readPages<PeriodRow>(async (a, b) => {
    const { data, error } = await page(a, b);
    if (error && MISSING.has(error.code)) return { data: [], error: null };
    return { data: data as PeriodRow[] | null, error };
  }, CAP);
  if (capped) throw new Error("returns_too_many");
  return rows.map((r) => ({
    id: r.id, saleId: r.sale_id, at: r.created_at, customerId: r.customer_id, reason: r.reason, total: Number(r.total), offDebt: Number(r.off_debt), moneyBack: Number(r.money_back), method: r.method,
    lines: r.wh_sale_return_lines.map((l) => ({ itemId: l.item_id, qty: Number(l.qty), price: Number(l.price) })),
  }));
}

/** Everything brought back between two moments. Empty while returns are not available. */
export async function listReturns(from: string, to: string): Promise<PeriodReturnDTO[]> {
  const supabase = await untyped();
  return readReturns((a, b) => supabase.from("wh_sale_returns").select(PERIOD_COLUMNS).gte("created_at", from).lt("created_at", to).order("id").range(a, b));
}

/** What came back of these sales, whenever it was. */
export async function listReturnsOfSales(saleIds: readonly string[]): Promise<PeriodReturnDTO[]> {
  const supabase = await untyped();
  const out: PeriodReturnDTO[] = [];
  for (let i = 0; i < saleIds.length; i += 100)
    out.push(...(await readReturns((a, b) => supabase.from("wh_sale_returns").select(PERIOD_COLUMNS).in("sale_id", saleIds.slice(i, i + 100)).order("id").range(a, b))));
  return out;
}

export async function returnSale(input: {
  saleId: string; lines: { lineId: string; qty: number }[]; reason: string; restock: boolean; method?: ReturnMethod; clientRef: string;
}): Promise<{ ok: true } | { ok: false; code: ReturnErrorCode }> {
  await getSession();
  const { error } = await (await untyped()).rpc("wh_return_sale", {
    p_sale: input.saleId, p_lines: input.lines.map((l) => ({ line_id: l.lineId, qty: l.qty })), p_reason: input.reason, p_restock: input.restock,
    p_client_ref: input.clientRef, ...(input.method ? { p_method: input.method } : {}),
  });
  return error ? { ok: false, code: returnErrorCode(error.message) } : { ok: true };
}
