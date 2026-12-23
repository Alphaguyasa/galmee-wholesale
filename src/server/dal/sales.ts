import "server-only";
import { receiptNumber } from "@/server/dal/receipt-number";
import { getSession } from "@/server/dal/session";
import { getWholesalePrices, isWholesaleCustomer, staffSellsWholesale } from "@/server/dal/wholesale-prices";
import { effectivePrice } from "@/lib/wholesale-price";
import { cashSaleArgs } from "@/lib/cash-sale";
import { dayStartUtc, shiftDay } from "@/lib/galmee/eth-calendar";
import { readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import type { AppLocale } from "@/i18n/routing";
import type { CashSaleInput, CreditSaleInput } from "@/server/validation";

export type CreditSaleResult =
  | { ok: true; saleId: string }
  | { ok: false; reason: "over_limit" | "override_not_allowed" | "no_stock" | "paid_too_much" | "unknown_item" | "locked" | "failed" };

/** Who may sell at another price than the list says (the same rule as in the database). */
export const mayAgree = (role: string) => role === "owner" || role === "manager";

/** Where the receipt of a sale lives: under its shop, or under the cash book when nobody is named on it. */
export const saleHref = (customerId: string | null, saleId: string) => (customerId ? `/customers/${customerId}/sales/${saleId}` : `/cash/sales/${saleId}`);

/** More sales than one counter makes in a day; only a guard against reading for ever. */
const DAY_CAP = 5000;

const DB_ERRORS: Record<string, Exclude<CreditSaleResult, { ok: true }>["reason"]> = {
  credit_limit_exceeded: "over_limit",
  override_not_allowed: "override_not_allowed",
  insufficient_stock: "no_stock",
  paid_exceeds_total: "paid_too_much",
  locked: "locked",
  paused: "locked",
};

/**
 * Records a sale through wh_record_credit_sale. Prices come from the items table and the shop's wholesale
 * prices (read through RLS). A price from the form counts only when the owner or a manager agreed on it, so a
 * tampered request from staff cannot change what a customer is charged (the database refuses it too). A wholesale buyer gets the wholesale price when the seller may sell at it (lib/wholesale-price).
 */
export async function recordCreditSale(input: CreditSaleInput): Promise<CreditSaleResult> {
  const supabase = await createClient();
  const ids = [...new Set(input.lines.map((l) => l.item))];
  const [{ data: items, error: itemsError }, session, wholesaleBuyer, wholesale, staffReady] = await Promise.all([
    supabase.from("items").select("id, price").eq("active", true).in("id", ids),
    getSession(),
    isWholesaleCustomer(input.customer),
    getWholesalePrices(ids),
    staffSellsWholesale(),
  ]);
  if (itemsError) return { ok: false, reason: "failed" };
  const prices = new Map(
    items.map((i) => [
      i.id,
      effectivePrice({ retail: i.price, wholesale: wholesale.get(i.id), wholesaleCustomer: wholesaleBuyer, role: session.profile.role, staffReady }).price,
    ]),
  );
  if (prices.size !== ids.length) return { ok: false, reason: "unknown_item" };

  const { data, error } = await supabase.rpc("wh_record_credit_sale", {
    p_lines: input.lines.map((l) => ({ item_id: l.item, qty: l.qty, price: mayAgree(session.profile.role) && l.price !== undefined ? l.price : prices.get(l.item) })),
    p_customer: input.customer,
    p_paid: input.paid,
    p_method: input.method,
    p_client_ref: input.clientRef,
    p_due: input.due,
    p_override: input.override,
    p_reason: input.reason,
  });
  if (!error && data) return { ok: true, saleId: data };
  if (!error) return { ok: false, reason: "failed" };
  const key = Object.keys(DB_ERRORS).find((k) => error.message.startsWith(k));
  return { ok: false, reason: key ? DB_ERRORS[key] : "failed" };
}

/**
 * Records a sale paid in full by a buyer who is not in the book, at the normal prices or the one agreed by the owner or a manager. The core `record_sale` books
 * the sale, takes the goods off the oldest stock and writes the payment; the same reference is never booked twice.
 */
export async function recordCashSale(input: CashSaleInput): Promise<CreditSaleResult> {
  const { profile } = await getSession();
  const supabase = await createClient();
  const ids = [...new Set(input.lines.map((l) => l.item))];
  const { data: items, error: itemsError } = await supabase.from("items").select("id, price").eq("active", true).in("id", ids);
  if (itemsError) return { ok: false, reason: "failed" };
  const prices = new Map(items.map((i) => [i.id, Number(i.price)]));
  if (prices.size !== ids.length) return { ok: false, reason: "unknown_item" };
  const sale = cashSaleArgs({ ...input, lines: input.lines.map((l) => ({ ...l, price: mayAgree(profile.role) && l.price !== undefined ? l.price : prices.get(l.item)! })) });
  const { data, error } = await supabase.rpc("record_sale", sale as never);
  if (!error && data) return { ok: true, saleId: data };
  const key = Object.keys(DB_ERRORS).find((k) => error?.message.startsWith(k));
  return { ok: false, reason: key ? DB_ERRORS[key] : "failed" };
}

export type CashSaleRowDTO = { id: string; at: string; total: number; method: string | null; items: string[] };

/** The day's sales to buyers who are not in the book, newest first. */
export async function listCashSales(day: string, locale: AppLocale): Promise<CashSaleRowDTO[]> {
  await getSession();
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("sales")
        .select("id, created_at, total, method, sale_lines(items(name_en, name_am, name_om))")
        .is("customer_id", null)
        .gte("created_at", dayStartUtc(day))
        .lt("created_at", dayStartUtc(shiftDay(day, 1)))
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    DAY_CAP,
  );
  return rows.map((s) => ({
    id: s.id,
    at: s.created_at,
    total: Number(s.total),
    method: s.method,
    items: s.sale_lines.flatMap((l) => (l.items ? [itemName(l.items, locale)] : [])),
  }));
}

export type SaleReceiptDTO = {
  id: string;
  /** Printed receipt number: the issued WS- number, or the short id if none could be issued. */
  ref: string;
  /** Null for a cash sale to a buyer who is not in the book. */
  customerId: string | null;
  customerName: string;
  createdAt: string;
  total: number;
  paid: number;
  method: string | null;
  lines: { lineId: string; name: string; unit: string; qty: number; price: number }[];
  /** Customer balance right after this sale; null when nothing went on credit. */
  balanceAfter: number | null;
  dueDate: string | null;
};

function itemName(item: { name_en: string; name_am: string | null; name_om: string | null }, locale: AppLocale) {
  if (locale === "am") return item.name_am || item.name_en;
  if (locale === "om") return item.name_om || item.name_en;
  return item.name_en;
}

/**
 * One sale with its lines and the balance it left, for the receipt. Every read goes through RLS,
 * so a sale from another shop is simply not found. `customerId` must match the sale (null: a sale to nobody in the book).
 */
export async function getSaleReceipt(saleId: string, customerId: string | null, locale: AppLocale): Promise<SaleReceiptDTO | null> {
  const supabase = await createClient();
  const found = supabase
    .from("sales")
    .select("id, customer_id, total, paid, method, created_at, customers(name), sale_lines(id, item_id, qty, price)")
    .eq("id", saleId);
  const { data: sale, error } = await (customerId ? found.eq("customer_id", customerId) : found.is("customer_id", null)).maybeSingle();
  if (error) throw new Error("sale_load_failed");
  if (!sale || (customerId && !sale.customers)) return null;

  const itemIds = [...new Set(sale.sale_lines.map((l) => l.item_id))];
  const { data: items, error: itemsError } = itemIds.length
    ? await supabase.from("items").select("id, name_en, name_am, name_om, unit").in("id", itemIds)
    : { data: [], error: null };
  if (itemsError) throw new Error("sale_load_failed");
  const byId = new Map(items.map((i) => [i.id, i]));

  const { data: debt, error: debtError } = await supabase
    .from("credit_ledger")
    .select("id, due_date")
    .eq("ref_table", "sales")
    .eq("ref_id", sale.id)
    .eq("type", "debt")
    .maybeSingle();
  if (debtError) throw new Error("sale_load_failed");

  let balanceAfter: number | null = null;
  if (debt) {
    const { data: row, error: rowError } = await supabase
      .from("wh_customer_statement")
      .select("balance_after")
      .eq("id", debt.id)
      .maybeSingle();
    if (rowError) throw new Error("sale_load_failed");
    balanceAfter = row?.balance_after ?? null;
  }

  return {
    id: sale.id,
    ref: await receiptNumber(supabase, "sale", sale.id),
    customerId: sale.customer_id,
    customerName: sale.customers?.name ?? "",
    createdAt: sale.created_at,
    total: sale.total,
    paid: sale.paid,
    method: sale.method,
    lines: sale.sale_lines.map((l) => {
      const item = byId.get(l.item_id);
      return { lineId: l.id, name: item ? itemName(item, locale) : "", unit: item?.unit ?? "", qty: l.qty, price: l.price };
    }),
    balanceAfter,
    dueDate: debt?.due_date ?? null,
  };
}
