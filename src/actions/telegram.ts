"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { parseNotifySettings, type NotifySettings } from "@/lib/galmee/notify-settings";
import type { ConfirmResult } from "@/lib/galmee/telegram-confirm";
import {
  createCustomerLinkCode,
  createMyLinkCode,
  decidePendingTelegramChat,
  revokeTelegramLink,
  saveNotifySettings,
  sendStatementTelegram,
} from "@/server/dal/telegram";
import { sendReceiptTelegram } from "@/server/dal/receipt-telegram";
import { getSession, redirectTo } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";
import { getTranslations } from "next-intl/server";
import type { TapAnswer } from "@/components/galmee/tap-form";

const notSaved = async (): Promise<TapAnswer> => ({ error: (await getTranslations("PriceCheck"))("errorSave") });

export type LinkState = { error?: string; url?: string } | undefined;

export async function connectTelegram(): Promise<LinkState> {
  const session = await getSession();
  const kind = session.profile.role === "owner" || session.profile.role === "manager" ? "owner" : "staff";
  const result = await createMyLinkCode(kind);
  return result.ok ? { url: result.url } : { error: result.error };
}

export async function disconnectTelegram(formData: FormData): Promise<TapAnswer> {
  await getSession();
  const parsed = uuidParam.safeParse(formData.get("link"));
  if (parsed.success && !(await revokeTelegramLink(parsed.data))) return notSaved();
  return redirectTo("/telegram");
}

/** Owner or manager: a one-time Telegram link for a shop (shown as a QR to scan at the counter). */
export async function inviteCustomerTelegram(_prev: LinkState, formData: FormData): Promise<LinkState> {
  const session = await getSession();
  if (session.profile.role !== "owner" && session.profile.role !== "manager") return { error: "errorRole" };
  const id = uuidParam.safeParse(formData.get("customer"));
  if (!id.success) return { error: "errorSave" };
  const result = await createCustomerLinkCode(id.data);
  return result.ok ? { url: result.url } : { error: result.error };
}

/** Owner or manager: stop a shop's Telegram connection. */
export async function disconnectCustomerTelegram(formData: FormData): Promise<TapAnswer> {
  await getSession();
  const link = uuidParam.safeParse(formData.get("link"));
  const customer = uuidParam.safeParse(formData.get("customer"));
  if (link.success && !(await revokeTelegramLink(link.data))) return notSaved();
  return redirectTo(customer.success ? `/customers/${customer.data}` : "/customers");
}

export type StatementState = { sent?: number; error?: string } | undefined;

/** Owner or manager: send the shop its statement on Telegram (the database checks the role, the shop and the daily limit). */
export async function sendCustomerStatement(_prev: StatementState, formData: FormData): Promise<StatementState> {
  const session = await getSession();
  if (session.profile.role !== "owner" && session.profile.role !== "manager") return { error: "errorRole" };
  const id = uuidParam.safeParse(formData.get("customer"));
  if (!id.success) return { error: "statementError" };
  const result = await sendStatementTelegram(id.data);
  return result.ok ? { sent: result.sent } : { error: result.error };
}

/** Anyone at the counter: send a sale or repayment receipt to the shop's Telegram (limit and business checked by the database). */
export async function sendReceipt(_prev: StatementState, formData: FormData): Promise<StatementState> {
  await getSession();
  const parsed = z
    .object({ kind: z.enum(["sale", "repayment"]), id: uuidParam, customer: uuidParam })
    .safeParse({ kind: formData.get("kind"), id: formData.get("id"), customer: formData.get("customer") });
  if (!parsed.success) return { error: "tgError" };
  const { kind, id, customer } = parsed.data;
  const result = await sendReceiptTelegram(kind, id, customer);
  if (!result.ok) return { error: result.error };
  revalidatePath("/[locale]/customers/[id]", "layout");
  return { sent: result.sent };
}

/** Owner or manager: the business's quiet hours and the holidays it keeps. */
export async function saveMessageTimes(input: NotifySettings): Promise<boolean> {
  const session = await getSession();
  if (session.profile.role !== "owner" && session.profile.role !== "manager") return false;
  const parsed = parseNotifySettings(input ?? {});
  if (!parsed) return false;
  const ok = await saveNotifySettings(parsed);
  if (ok) revalidatePath("/[locale]/telegram", "page");
  return ok;
}

export async function decideTelegramChat(id: unknown, accept: unknown): Promise<ConfirmResult> {
  await getSession();
  const parsed = z.object({ id: z.uuid(), accept: z.boolean() }).safeParse({ id, accept });
  if (!parsed.success) return { ok: false, reason: "generic" };
  const r = await decidePendingTelegramChat(parsed.data.id, parsed.data.accept);
  revalidatePath("/[locale]/telegram", "page");
  return r;
}
