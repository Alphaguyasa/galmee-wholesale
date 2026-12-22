import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getTranslations } from "next-intl/server";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { renderTelegramText } from "@/lib/galmee/receipt";
import type { ReceiptKind } from "@/lib/receipt";
import { RECEIPT_SEND_LIMIT, receiptSendError, type ReceiptSendError } from "@/lib/receipt-telegram";
import { creditSaleReceiptData, repaymentReceiptData } from "@/lib/wholesale-receipt";
import { createClient } from "@/lib/supabase/server";
import { getPaymentReceipt } from "./customers";
import { getSaleReceipt } from "./sales";
import { getSession } from "./session";
import { getCustomerSms } from "./sms";
import { listCustomerTelegramLinks } from "./telegram";

const TABLE = { sale: "sales", repayment: "payments" } as const;

export type ReceiptTelegramDTO = {
  /** Staff may send but cannot see which shops are connected, so for them it is not known before trying. */
  connected: boolean | null;
  sends: number;
};

/** What the receipt page needs to offer "Send to Telegram". Null when the sends cannot be read: the button stays away. */
export async function getReceiptTelegram(kind: ReceiptKind, id: string, customerId: string): Promise<ReceiptTelegramDTO | null> {
  const { profile } = await getSession();
  const canSee = profile.role === "owner" || profile.role === "manager";
  // wh_receipt_sends is newer than the generated types.
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const [links, sends] = await Promise.all([
    canSee ? listCustomerTelegramLinks(customerId) : null,
    supabase.from("wh_receipt_sends").select("id").eq("ref_table", TABLE[kind]).eq("ref_id", id).limit(RECEIPT_SEND_LIMIT),
  ]);
  if (sends.error) return null;
  return { connected: links ? links.length > 0 : null, sends: sends.data.length };
}

/**
 * Queues one receipt to every Telegram chat the shop connected, in the shop's message language. The text is built
 * here from the stored record, never taken from the browser; the database checks the business, the receipt number
 * and the limit again.
 */
export async function sendReceiptTelegram(
  kind: ReceiptKind,
  id: string,
  customerId: string,
): Promise<{ ok: true; sent: number } | { ok: false; error: ReceiptSendError }> {
  const [{ tenant }, { lang }] = await Promise.all([getSession(), getCustomerSms(customerId)]);
  const t = await getTranslations({ locale: lang, namespace: "Receipt" });
  const common = { tenant: { name: tenant.name }, lang };
  let body: string;
  if (kind === "sale") {
    const sale = await getSaleReceipt(id, customerId, lang);
    if (!sale) return { ok: false, error: "tgNotFound" };
    body = renderTelegramText(
      creditSaleReceiptData(sale, {
        ...common,
        ethDate: formatEthiopianDate(sale.createdAt, lang),
        footer: sale.dueDate ? t("payBackBy", { date: formatEthiopianDate(sale.dueDate, lang) }) : undefined,
      }),
    );
  } else {
    const payment = await getPaymentReceipt(id, customerId);
    if (!payment) return { ok: false, error: "tgNotFound" };
    body = renderTelegramText(
      repaymentReceiptData(payment, { ...common, ethDate: formatEthiopianDate(payment.createdAt, lang), lineLabel: t("repaidLine") }),
    );
  }
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { data, error } = await supabase.rpc("wh_queue_receipt", { p_kind: kind, p_id: id, p_body: body });
  if (error) return { ok: false, error: receiptSendError(error.message) };
  return { ok: true, sent: typeof data === "number" ? data : 1 };
}
