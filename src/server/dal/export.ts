import "server-only";
import { formatEthiopianShort } from "@/lib/ethiopian-calendar";
import { addisDay, addisTime, toCsv, type CsvCell, type ExportKind } from "@/lib/csv";
import { addisToday, shiftIsoDay } from "@/lib/daily-cash";
import { createClient } from "@/lib/supabase/server";
import { readByIds } from "@/lib/read-pages";
import { printedReceiptNo } from "@/lib/receipt";
import { listCashMoves } from "./cash-moves";
import { listReturns } from "./returns";
import { getUserId } from "./session";

type Client = Awaited<ReturnType<typeof createClient>>;

const PAGE = 1000;
// A hard stop so one request cannot run forever; far above a town wholesaler's book.
const MAX_ROWS = 200_000;

/** Reads every page of a query (PostgREST returns at most 1000 rows per request). */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error || !data) throw new Error("export_load_failed");
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

export type ExportAccess = "ok" | "logged_out" | "not_allowed";

/**
 * Only the owner or a manager may download the whole book (`book`); any active member may
 * download one shop's statement (`statement`), which they can already see on screen.
 */
export async function checkExportAccess(scope: "book" | "statement" = "book"): Promise<ExportAccess> {
  const userId = await getUserId();
  if (!userId) return "logged_out";
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("role, active").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("profile_failed");
  if (!data?.active) return "not_allowed";
  if (scope === "book" && data.role !== "owner" && data.role !== "manager") return "not_allowed";
  return "ok";
}

function dateCells(iso: string): CsvCell[] {
  return [addisDay(iso), addisTime(iso), formatEthiopianShort(iso)];
}

const DATE_HEADER = ["date", "time", "ethiopian_date"];

async function customersCsv(supabase: Client): Promise<string> {
  const [rows, wholesale, ageing] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("customer_balances")
        .select("customer_id, name, phone, credit_limit, balance")
        .order("name")
        .order("customer_id")
        .range(from, to),
    ),
    readAll((from, to) => supabase.from("wh_wholesale_customers").select("customer_id").order("customer_id").range(from, to)),
    readAll((from, to) => supabase.from("wh_customer_ageing").select("customer_id, oldest_days").order("customer_id").range(from, to)),
  ]);
  // The oldest debt still open; the balances only know the first debt ever.
  const since = new Map(ageing.flatMap((a) => (a.customer_id && a.oldest_days !== null ? [[a.customer_id, shiftIsoDay(addisToday(), -a.oldest_days)] as const] : [])));
  const atWholesale = new Set(wholesale.map((w) => w.customer_id));
  return toCsv(
    ["name", "phone", "credit_limit", "owes", "owing_since", "owing_since_ethiopian", "wholesale_price"],
    rows.map((r) => {
      const day = since.get(r.customer_id ?? "") ?? null;
      return [
        r.name,
        r.phone,
        r.credit_limit,
        r.balance ?? 0,
        day,
        day ? formatEthiopianShort(`${day}T12:00:00+03:00`) : null,
        r.customer_id && atWholesale.has(r.customer_id) ? "yes" : "no",
      ];
    }),
  );
}

/** The line that takes a wrong repayment back is a debt in the credit book, but nobody bought anything. */
const entryType = (r: { type: string | null; ref_table: string | null }) => (r.ref_table === "repayment_voids" ? "repayment_taken_back" : r.type);

async function ledgerCsv(supabase: Client): Promise<string> {
  const rows = await readAll((from, to) =>
    supabase
      .from("credit_ledger")
      .select("id, created_at, type, amount, due_date, note, ref_table, customers(name)")
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return toCsv(
    [...DATE_HEADER, "customer", "type", "amount", "pay_back_by", "note"],
    rows.map((r) => [...dateCells(r.created_at), r.customers?.name, entryType(r), r.amount, r.due_date, r.note]),
  );
}

async function paymentsCsv(supabase: Client): Promise<string> {
  const rows = await readAll((from, to) =>
    supabase
      .from("payments")
      .select("id, created_at, amount, method, reference, ref_table, customers(name)")
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return toCsv(
    [...DATE_HEADER, "customer", "amount", "method", "reference", "kind"],
    rows.map((r) => [
      ...dateCells(r.created_at),
      r.customers?.name,
      r.amount,
      r.method,
      r.reference,
      r.ref_table === "sales" ? "paid_at_sale" : r.ref_table === "repayment_voids" ? "repayment_taken_back" : "repayment",
    ]),
  );
}

/** The numbers already printed, by sale; a sale whose receipt nobody opened yet has none and shows its short code. */
async function receiptNumbers(supabase: Client): Promise<Map<string, string>> {
  const rows = await readAll((from, to) => supabase.from("wh_receipts").select("ref_id, receipt_no").eq("ref_table", "sales").order("ref_id").range(from, to));
  return new Map(rows.map((r) => [r.ref_id, r.receipt_no]));
}
const saleNo = (id: string, issued: Map<string, string>) => `#${printedReceiptNo("sale", id, issued.get(id))}`;

/** What is owed to suppliers: every bill and payment, wrong ones marked with their reason instead of left out. */
async function suppliersCsv(supabase: Client): Promise<string> {
  const [names, rows] = await Promise.all([
    readAll((from, to) => supabase.from("wh_suppliers").select("id, name, phone").order("id").range(from, to)),
    readAll((from, to) =>
      supabase.from("wh_supplier_entries").select("id, supplier_id, kind, amount, day, due_date, method, note, void_reason").order("day").order("created_at").order("id").range(from, to),
    ),
  ]);
  const byId = new Map(names.map((s) => [s.id, s]));
  return toCsv(
    ["day", "ethiopian_date", "supplier", "phone", "kind", "amount", "pay_by", "method", "note", "struck_out_because"],
    rows.map((r) => [
      r.day, formatEthiopianShort(`${r.day}T09:00:00Z`), byId.get(r.supplier_id)?.name, byId.get(r.supplier_id)?.phone, r.kind === "payment" ? "paid" : "goods_on_credit", r.amount, r.due_date, r.method, r.note, r.void_reason,
    ]),
  );
}

/** Money that left the drawer, or was put in, without a sale. */
async function movesCsv(): Promise<string> {
  const moves = await listCashMoves("2000-01-01", addisDay(new Date().toISOString()));
  return toCsv(
    ["day", "ethiopian_date", "kind", "category", "amount", "method", "note", "by", "struck_out_because"],
    [...moves].reverse().map((m) => [m.day, formatEthiopianShort(`${m.day}T09:00:00Z`), m.kind, m.category, m.amount, m.method, m.note, m.byName, m.struckOut]),
  );
}

async function salesCsv(supabase: Client): Promise<string> {
  const [rows, issued] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("sales")
        .select("id, created_at, total, paid, method, customers(name)")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    receiptNumbers(supabase),
  ]);
  return toCsv(
    [...DATE_HEADER, "receipt", "customer", "total", "paid", "on_credit", "method"],
    rows.map((r) => [
      ...dateCells(r.created_at),
      saleNo(r.id, issued),
      r.customers?.name,
      r.total,
      r.paid,
      Math.max(Number(r.total) - Number(r.paid), 0),
      r.method,
    ]),
  );
}

/** What was sold on every sale: one row per item, at the price it was sold for. */
async function saleLinesCsv(supabase: Client): Promise<string> {
  const [rows, issued] = await Promise.all([
    readAll((from, to) =>
      supabase.from("sale_lines").select("id, sale_id, qty, price, items(sku, name_en, unit), sales!inner(created_at, customers(name))").order("id").range(from, to),
    ),
    receiptNumbers(supabase),
  ]);
  return toCsv(
    [...DATE_HEADER, "receipt", "customer", "sku", "item", "unit", "qty", "price", "line_total"],
    [...rows]
      .sort((a, b) => a.sales.created_at.localeCompare(b.sales.created_at) || a.sale_id.localeCompare(b.sale_id) || a.id.localeCompare(b.id))
      .map((r) => [
        ...dateCells(r.sales.created_at), saleNo(r.sale_id, issued), r.sales.customers?.name, r.items?.sku, r.items?.name_en, r.items?.unit, r.qty, r.price,
        Math.round(Number(r.qty) * Number(r.price) * 100) / 100,
      ]),
  );
}

/** Every return: what came back, from whom, and where the money went. */
async function returnsCsv(supabase: Client): Promise<string> {
  const returns = await listReturns("2000-01-01T00:00:00Z", new Date(Date.now() + 86_400_000).toISOString());
  const names = async (table: "customers" | "items", ids: string[]) =>
    table === "customers"
      ? new Map((await readByIds(ids, (some, a, b) => supabase.from("customers").select("id, name").in("id", some).order("id").range(a, b))).map((r) => [r.id, r.name]))
      : new Map((await readByIds(ids, (some, a, b) => supabase.from("items").select("id, name_en").in("id", some).order("id").range(a, b))).map((r) => [r.id, r.name_en]));
  const [issued, shops, items] = await Promise.all([
    receiptNumbers(supabase),
    names("customers", [...new Set(returns.flatMap((r) => (r.customerId ? [r.customerId] : [])))]),
    names("items", [...new Set(returns.flatMap((r) => r.lines.map((l) => l.itemId)))]),
  ]);
  return toCsv(
    [...DATE_HEADER, "receipt", "customer", "goods", "total", "off_debt", "money_back", "method", "reason"],
    [...returns]
      .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
      .map((r) => [
        ...dateCells(r.at),
        saleNo(r.saleId, issued),
        r.customerId ? shops.get(r.customerId) : null,
        r.lines.map((l) => `${items.get(l.itemId) ?? "?"} x ${l.qty}`).join("; "),
        r.total,
        r.offDebt,
        r.moneyBack,
        r.method,
        r.reason,
      ]),
  );
}

async function itemsCsv(supabase: Client): Promise<string> {
  const [items, stock, wholesale, packs] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("items")
        .select("id, sku, name_en, name_am, name_om, category, unit, price, cost, reorder_level, active")
        .order("name_en")
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase.from("item_stock").select("item_id, qty_on_hand, next_expiry").order("item_id").range(from, to),
    ),
    readAll((from, to) => supabase.from("wh_item_prices").select("item_id, wholesale_price").order("item_id").range(from, to)),
    readAll((from, to) => supabase.from("wh_item_packs").select("pack_item_id, unit_item_id, units").order("pack_item_id").range(from, to)),
  ]);
  const onHand = new Map(stock.map((s) => [s.item_id, s]));
  const wholesalePrice = new Map(wholesale.map((w) => [w.item_id, w.wholesale_price]));
  const names = new Map(items.map((i) => [i.id, i.name_en]));
  const pack = new Map(packs.map((p) => [p.pack_item_id, p]));
  return toCsv(
    ["sku", "name_en", "name_am", "name_om", "category", "unit", "price", "wholesale_price", "cost", "on_hand", "next_expiry", "reorder_level", "active", "opens_into", "pieces_inside"],
    items.map((i) => [
      i.sku,
      i.name_en,
      i.name_am,
      i.name_om,
      i.category,
      i.unit,
      i.price,
      wholesalePrice.get(i.id),
      i.cost,
      onHand.get(i.id)?.qty_on_hand ?? 0,
      onHand.get(i.id)?.next_expiry,
      i.reorder_level,
      i.active ? "yes" : "no",
      names.get(pack.get(i.id)?.unit_item_id ?? ""),
      pack.get(i.id)?.units,
    ]),
  );
}

/** The whole of one part of the business's book as CSV. RLS keeps it to the caller's business. */
export async function buildExport(kind: ExportKind): Promise<string> {
  const supabase = await createClient();
  switch (kind) {
    case "customers":
      return customersCsv(supabase);
    case "ledger":
      return ledgerCsv(supabase);
    case "payments":
      return paymentsCsv(supabase);
    case "sales":
      return salesCsv(supabase);
    case "lines":
      return saleLinesCsv(supabase);
    case "returns":
      return returnsCsv(supabase);
    case "items":
      return itemsCsv(supabase);
    case "suppliers":
      return suppliersCsv(supabase);
    case "moves":
      return movesCsv();
  }
}

/**
 * One shop's full statement (every debt and repayment with the running balance), oldest first.
 * Null when the customer is not in the caller's business (RLS hides it).
 */
export async function buildStatementExport(customerId: string): Promise<string | null> {
  const supabase = await createClient();
  const { data: customer, error } = await supabase
    .from("customers")
    .select("id, name, phone")
    .eq("id", customerId)
    .maybeSingle();
  if (error) throw new Error("export_load_failed");
  if (!customer) return null;

  const rows = await readAll((from, to) =>
    supabase
      .from("wh_customer_statement")
      .select("id, type, amount, balance_after, created_at, due_date, note, ref_table")
      .eq("customer_id", customerId)
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return toCsv(
    [...DATE_HEADER, "customer", "phone", "type", "amount", "balance_after", "pay_back_by", "note"],
    rows.flatMap((r) =>
      r.created_at
        ? [[...dateCells(r.created_at), customer.name, customer.phone, entryType(r), r.amount, r.balance_after, r.due_date, r.note]]
        : [],
    ),
  );
}
