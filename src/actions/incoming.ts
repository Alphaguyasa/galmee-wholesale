"use server";

import { getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import type { IncomingError } from "@/lib/incoming";
import { confirmIncoming, undoIncoming } from "@/server/dal/incoming";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

export type IncomingState = { error: IncomingError } | undefined;

/** Writes the payment on the account of the shop whose sale it fits (owner and managers; the database checks it again). */
export async function confirmPayment(_prev: IncomingState, formData: FormData): Promise<IncomingState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const event = uuidParam.safeParse(formData.get("event"));
  if (!event.success) return { error: "errorSave" };
  const saved = await confirmIncoming(event.data);
  if (!saved.ok) return { error: saved.error };
  revalidatePath("/[locale]", "layout");
  return undefined;
}

/** Strikes that repayment out again and puts the payment back on the list. */
export async function takePaymentBack(_prev: IncomingState, formData: FormData): Promise<IncomingState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const event = uuidParam.safeParse(formData.get("event"));
  if (!event.success) return { error: "errorSave" };
  const t = await getTranslations("Incoming");
  const saved = await undoIncoming(event.data, t("undoReason"));
  if (!saved.ok) return { error: saved.error };
  revalidatePath("/[locale]", "layout");
  return undefined;
}
