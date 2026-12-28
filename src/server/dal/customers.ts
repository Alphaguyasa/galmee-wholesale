import "server-only";
import { phoneSearch } from "@/lib/phone";
import { sameName } from "@/lib/same-name";
import { receiptNumber } from "@/server/dal/receipt-number";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";

export type CustomerRowDTO = {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  daysOwing: number | null;
};

export type CustomerDetailDTO = CustomerRowDTO & { creditLimit: number | null };

export type AgeingRowDTO = {
  id: string;
  name: string;
  phone: string | null;
  days0To30: number;
  days31To60: number;
  daysOver60: number;
  total: number;
  oldestDays: number;
};

export type StatementRowDTO = {
  id: string;
  isDebt: boolean;
  amount: number;
  balanceAfter: number;
  at: string;
  note: string | null;
  /** A balance carried over from before (typed in or read from the notebook), not a sale. */
  isOpening: boolean;
  /** Goods brought back: the debt went down without money. */
  isReturn: boolean;
  /** The sale or payment this row came from, for reprinting its receipt. */
  receipt: { kind: "sale" | "payment"; id: string } | null;
};

/** Days since the oldest debt still open, by shop. `oldest_debt_at` of the balances is the first debt ever, also one paid long ago. */
async function daysOwing(ids: readonly string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const supabase = await createClient();
  const rows = await readByIds(ids, (some, from, to) =>
    supabase.from("wh_customer_ageing").select("customer_id, oldest_days").in("customer_id", some).order("customer_id").range(from, to),
  );
  return new Map(rows.flatMap((r) => (r.customer_id && r.oldest_days !== null ? [[r.customer_id, r.oldest_days] as const] : [])));
}

/** Far more shops than one business sells to; only a guard against reading for ever. */
const SHOP_CAP = 10_000;
/** Rows a list screen shows before it asks to search. */
export const LIST_ROWS = 200;

/** Every customer, the biggest debt first. `query` is already sanitised by the caller. */
export async function listCustomers(query: string): Promise<CustomerRowDTO[]> {
  const supabase = await createClient();
  const { rows } = await readPages((from, to) => {
    let request = supabase.from("customer_balances").select("customer_id, name, phone, balance");
    if (query) request = request.or(`name.ilike.*${query}*,phone.ilike.*${phoneSearch(query) ?? query}*`);
    return request.order("balance", { ascending: false }).order("name").order("customer_id").range(from, to);
  }, SHOP_CAP);
  const days = await daysOwing(rows.flatMap((r) => (r.customer_id && (r.balance ?? 0) > 0 ? [r.customer_id] : [])));
  return rows.flatMap((row) =>
    row.customer_id && row.name
      ? [
          {
            id: row.customer_id,
            name: row.name,
            phone: row.phone,
            balance: row.balance ?? 0,
            daysOwing: days.get(row.customer_id) ?? null,
          },
        ]
      : [],
  );
}

export async function getOwedSummary(): Promise<{ totalOwed: number; debtors: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("wh_owed_summary");
  if (error || !data?.[0]) throw new Error("summary_load_failed");
  return { totalOwed: data[0].total_owed, debtors: data[0].debtors };
}

export async function getCustomer(id: string): Promise<CustomerDetailDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_balances")
    .select("customer_id, name, phone, balance, credit_limit")
    .eq("customer_id", id)
    .maybeSingle();
  if (error) throw new Error("customer_load_failed");
  if (!data?.customer_id || !data.name) return null;
  return {
    id: data.customer_id,
    name: data.name,
    phone: data.phone,
    balance: data.balance ?? 0,
    daysOwing: (data.balance ?? 0) > 0 ? ((await daysOwing([data.customer_id])).get(data.customer_id) ?? null) : null,
    creditLimit: data.credit_limit,
  };
}

export type CustomerInput = { name: string; phone: string | null; creditLimit: number | null; notes: string | null };

export type CustomerSaveResult =
  | { ok: true; id: string }
  | { ok: false; reason: "phone_taken" | "same_name"; other: { id: string; name: string } }
  | { ok: false; reason: "locked" | "failed" };

const saveError = (message: string | undefined): CustomerSaveResult => ({
  ok: false,
  reason: /^(locked|paused)$/.test(message?.trim() ?? "") ? "locked" : "failed",
});

/** The customer who already has this phone, however it was written (0911…, +251911…), or null. */
async function phoneOwner(phone: string, exceptId?: string): Promise<{ id: string; name: string } | null> {
  const supabase = await createClient();
  const digits = phone.replace(/^(\+251|0)/, "");
  let query = supabase.from("customers").select("id, name").in("phone", [`0${digits}`, `+251${digits}`]).order("created_at").limit(1);
  if (exceptId) query = query.neq("id", exceptId);
  const { data, error } = await query;
  // "Nobody has this phone" must be true, or one buyer gets two books.
  if (error) throw new Error("phone_check_failed");
  return data[0] ?? null;
}

/** A customer of this name who has no phone either, or null: two of them cannot be told apart, and one of them is the form sent twice. */
async function nameWithoutPhone(name: string): Promise<{ id: string; name: string } | null> {
  const supabase = await createClient();
  const like = name.trim().replace(/[\\%_]/g, "\\$&").replace(/\s+/g, "%");
  const { data, error } = await supabase.from("customers").select("id, name").is("phone", null).ilike("name", like).order("created_at").limit(50);
  if (error) throw new Error("name_check_failed");
  return data.find((c) => sameName(c.name, name)) ?? null;
}

const toRow = (input: CustomerInput) => ({ name: input.name, phone: input.phone, credit_limit: input.creditLimit, notes: input.notes });

export async function addCustomer(input: CustomerInput): Promise<CustomerSaveResult> {
  const other = input.phone ? await phoneOwner(input.phone) : await nameWithoutPhone(input.name);
  if (other) return { ok: false, reason: input.phone ? "phone_taken" : "same_name", other };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").insert(toRow(input)).select("id").single();
  return error ? saveError(error.message) : { ok: true, id: data.id };
}

/** Owner and manager only: the policy on customers lets nobody else change a row (then nothing comes back). */
export async function updateCustomer(id: string, input: CustomerInput): Promise<CustomerSaveResult> {
  const other = input.phone ? await phoneOwner(input.phone, id) : null;
  if (other) return { ok: false, reason: "phone_taken", other };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").update(toRow(input)).eq("id", id).select("id");
  return error || data.length !== 1 ? saveError(error?.message) : { ok: true, id };
}

export type CustomerDetailsDTO = CustomerInput & { id: string };

/** What the edit screen changes, and the note on the customer's page. */
export async function getCustomerDetails(id: string): Promise<CustomerDetailsDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").select("id, name, phone, credit_limit, notes").eq("id", id).maybeSingle();
  if (error) throw new Error("customer_load_failed");
  return data ? { id: data.id, name: data.name, phone: data.phone, creditLimit: data.credit_limit, notes: data.notes } : null;
}

/** What an import must not add again: the phones of the business's customers, and the names of those without one. */
export async function listKnownCustomers(): Promise<{ phones: string[]; namesWithoutPhone: string[] }> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) => supabase.from("customers").select("name, phone").order("id").range(from, to),
    50_000,
  );
  return { phones: rows.flatMap((r) => (r.phone ? [r.phone] : [])), namesWithoutPhone: rows.flatMap((r) => (r.phone ? [] : [r.name])) };
}

/** Adds many customers in one insert; all or nothing. Returns how many were added, or null on error. */
export async function addCustomers(
  rows: { name: string; phone: string | null; creditLimit: number | null }[],
): Promise<number | null> {
  if (rows.length === 0) return 0;
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("customers")
    .insert(
      rows.map((r) => ({ name: r.name, phone: r.phone, credit_limit: r.creditLimit })),
      { count: "exact" },
    );
  return error ? null : (count ?? rows.length);
}

/** Customers with unpaid debt older than 30 days first. */
export async function listAgeing(): Promise<AgeingRowDTO[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("wh_customer_ageing")
        .select("customer_id, name, phone, days_0_30, days_31_60, days_over_60, total, oldest_days")
        .order("days_over_60", { ascending: false })
        .order("days_31_60", { ascending: false })
        .order("total", { ascending: false })
        .order("customer_id")
        .range(from, to),
    SHOP_CAP,
  );
  return rows.flatMap((row) =>
    row.customer_id && row.name
      ? [
          {
            id: row.customer_id,
            name: row.name,
            phone: row.phone,
            days0To30: row.days_0_30 ?? 0,
            days31To60: row.days_31_60 ?? 0,
            daysOver60: row.days_over_60 ?? 0,
            total: row.total ?? 0,
            oldestDays: row.oldest_days ?? 0,
          },
        ]
      : [],
  );
}

export async function getAgeingTotals(): Promise<{ days0To30: number; days31To60: number; daysOver60: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("wh_ageing_totals");
  if (error || !data?.[0]) throw new Error("ageing_totals_failed");
  return {
    days0To30: data[0].days_0_30,
    days31To60: data[0].days_31_60,
    daysOver60: data[0].days_over_60,
  };
}

/** Lines of the credit book the shop page shows at first. */
export const STATEMENT_ROWS = 100;
const STATEMENT_CAP = 5000;

/** Every debt and repayment for one customer, newest first, with the balance after each. */
export async function getStatement(customerId: string): Promise<StatementRowDTO[]> {
  const supabase = await createClient();
  const { rows } = await readPages(
    (from, to) =>
      supabase
        .from("wh_customer_statement")
        .select("id, type, amount, balance_after, created_at, note, ref_table, ref_id")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    STATEMENT_CAP,
  );
  return rows.flatMap((row) =>
    row.id && row.created_at
      ? [
          {
            id: row.id,
            isDebt: row.type === "debt",
            amount: row.amount ?? 0,
            balanceAfter: row.balance_after ?? 0,
            at: row.created_at,
            note: row.note,
            isOpening: row.ref_table === "wh_opening_balances" || row.ref_table === "import_drafts",
            isReturn: row.ref_table === "wh_sale_returns",
            receipt:
              row.ref_id && row.ref_table === "sales"
                ? { kind: "sale" as const, id: row.ref_id }
                : row.ref_id && row.ref_table === "payments"
                  ? { kind: "payment" as const, id: row.ref_id }
                  : null,
          },
        ]
      : [],
  );
}

export type PaymentReceiptDTO = {
  id: string;
  ref: string;
  customerId: string;
  customerName: string;
  amount: number;
  method: string;
  reference: string | null;
  createdAt: string;
  /** Balance right after this repayment (from the statement), null if the ledger row is missing. */
  balanceAfter: number | null;
};

/** One repayment for its receipt. RLS hides other shops' payments; `customerId` must match. */
export async function getPaymentReceipt(paymentId: string, customerId: string): Promise<PaymentReceiptDTO | null> {
  const supabase = await createClient();
  const { data: payment, error } = await supabase
    .from("payments")
    .select("id, customer_id, amount, method, reference, created_at, customers(name)")
    .eq("id", paymentId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (error) throw new Error("payment_load_failed");
  if (!payment?.customer_id || !payment.customers) return null;

  const { data: row, error: rowError } = await supabase
    .from("wh_customer_statement")
    .select("balance_after")
    .eq("ref_table", "payments")
    .eq("ref_id", payment.id)
    .maybeSingle();
  if (rowError) throw new Error("payment_load_failed");

  return {
    id: payment.id,
    ref: await receiptNumber(supabase, "repayment", payment.id),
    customerId: payment.customer_id,
    customerName: payment.customers.name,
    amount: payment.amount,
    method: payment.method,
    reference: payment.reference,
    createdAt: payment.created_at,
    balanceAfter: row?.balance_after ?? null,
  };
}
