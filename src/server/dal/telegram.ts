import "server-only";
import { createClient } from "@/lib/supabase/server";
import { fromRow, type NotifySettings } from "@/lib/galmee/notify-settings";
import { parseConfirmResult, parsePendingRows, type ConfirmResult, type PendingChat } from "@/lib/galmee/telegram-confirm";

export type TelegramLinkDTO = { id: string; lang: string; createdAt: string };

/** The caller's own active Telegram connections in this business (RLS: own rows, or all for owner/manager). */
export async function listMyTelegramLinks(userId: string): Promise<TelegramLinkDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bot_links")
    .select("id, lang, created_at")
    .eq("user_id", userId)
    .eq("active", true)
    .order("created_at", { ascending: false });
  if (error) throw new Error("telegram_load_failed");
  return data.map((l) => ({ id: l.id, lang: l.lang, createdAt: l.created_at }));
}

export type LinkCodeResult = { ok: true; url: string } | { ok: false; error: "errorBotOff" | "errorTooMany" | "errorSave" };

/**
 * A one-time Telegram link (valid 15 minutes) that connects the caller's own chat. Owners and
 * managers get an owner connection (evening summary, /today, /owed); staff get a staff one.
 */
export async function createMyLinkCode(kind: "owner" | "staff"): Promise<LinkCodeResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bot_create_link_code", { p_kind: kind });
  if (error) {
    if (error.message.includes("bot_not_configured")) return { ok: false, error: "errorBotOff" };
    if (error.message.includes("too_many_codes")) return { ok: false, error: "errorTooMany" };
    return { ok: false, error: "errorSave" };
  }
  if (typeof data !== "string" || !/^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=[A-Z2-9]{20}$/.test(data)) {
    return { ok: false, error: "errorSave" };
  }
  return { ok: true, url: data };
}

export async function revokeTelegramLink(linkId: string): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("bot_revoke_link", { p_link: linkId });
  return !error;
}

export type CustomerTelegramDTO = { id: string; createdAt: string };

/** A shop's active Telegram connections (owner/manager see them through RLS; others get none). */
export async function listCustomerTelegramLinks(customerId: string): Promise<CustomerTelegramDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bot_links")
    .select("id, created_at")
    .eq("kind", "customer")
    .eq("customer_id", customerId)
    .eq("active", true)
    .order("created_at", { ascending: false });
  if (error) throw new Error("customer_telegram_load_failed");
  return data.map((l) => ({ id: l.id, createdAt: l.created_at }));
}

/** One-time link (15 minutes) that lets this shop connect its own Telegram to see what it owes. Owner/manager. */
export async function createCustomerLinkCode(customerId: string): Promise<LinkCodeResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bot_create_link_code", { p_kind: "customer", p_customer: customerId });
  if (error) {
    if (error.message.includes("bot_not_configured")) return { ok: false, error: "errorBotOff" };
    if (error.message.includes("too_many_codes")) return { ok: false, error: "errorTooMany" };
    return { ok: false, error: "errorSave" };
  }
  if (typeof data !== "string" || !/^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=[A-Z2-9]{20}$/.test(data)) {
    return { ok: false, error: "errorSave" };
  }
  return { ok: true, url: data };
}

export type StatementSendResult =
  | { ok: true; sent: number }
  | { ok: false; error: "statementNotConnected" | "statementTooMany" | "errorRole" | "statementNotFound" | "statementError" };

/**
 * Owner/manager: queue this shop's statement (last entries and what it owes now) to every Telegram chat the shop
 * connected. The text is written by the database in each chat's language; at most 3 a day per chat.
 */
export async function sendStatementTelegram(customerId: string): Promise<StatementSendResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("wh_send_statement", { p_customer: customerId });
  if (error) {
    const m = error.message;
    if (m.includes("not_connected")) return { ok: false, error: "statementNotConnected" };
    if (m.includes("too_many")) return { ok: false, error: "statementTooMany" };
    if (m.includes("not_allowed")) return { ok: false, error: "errorRole" };
    if (m.includes("customer_not_found")) return { ok: false, error: "statementNotFound" };
    return { ok: false, error: "statementError" };
  }
  return { ok: true, sent: typeof data === "number" ? data : 0 };
}

/** The business's message times (quiet hours, holidays kept); the defaults when never saved or unreadable. */
export async function getNotifySettings(): Promise<NotifySettings> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("tenant_notify_settings_get");
  return fromRow(error ? null : data?.[0]);
}

/** Saves the message times; the database allows owners and managers only and checks the bounds again. */
export async function saveNotifySettings(settings: NotifySettings): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("tenant_notify_settings_set", {
    p_quiet_from: settings.quietFrom,
    p_quiet_to: settings.quietTo,
    p_observance: settings.observance,
  });
  return !error;
}

/**
 * Telegram chats that opened a link this person made (or one made for them) and wait for a yes
 * (core_bot_18). Empty while that database change is not applied, so the card stays hidden.
 */
export async function getPendingTelegramChats(): Promise<PendingChat[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bot_pending_links");
  return error ? [] : parsePendingRows(data);
}

/** Connects (accept) or refuses a waiting chat; the database checks who may answer and the 10 minutes. */
export async function decidePendingTelegramChat(id: string, accept: boolean): Promise<ConfirmResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bot_confirm_link", { p_id: id, p_accept: accept });
  return error ? { ok: false, reason: "generic" } : parseConfirmResult(data);
}
