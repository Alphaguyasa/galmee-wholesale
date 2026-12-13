"use server";

import { canSetCustomerSms, canSwitchWeeklySms, checkTypedCount, parseSmsLang, planWeeklySms } from "@/lib/weekly-sms";
import { getCustomer } from "@/server/dal/customers";
import { getSession, redirectTo } from "@/server/dal/session";
import { getWeeklySmsInputs, setCustomerSms, setWeeklySmsOn } from "@/server/dal/sms";
import { uuidParam } from "@/server/validation";
import type { FormState } from "./auth";

/**
 * Owner only: turns the Monday balance SMS on or off for the whole business. Turning it on messages every listed
 * shop, so the owner must type the number of shops shown; it is checked here against a fresh count, so a screen
 * left open while shops were added cannot switch it on for more shops than the owner saw.
 */
export async function switchWeeklySms(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (!canSwitchWeeklySms(session.profile.role)) return { error: "errorRole" };
  const on = formData.get("on");
  if (on !== "1" && on !== "0") return { error: "errorSave" };
  if (on === "1") {
    const inputs = await getWeeklySmsInputs();
    const check = checkTypedCount(formData.get("confirm"), planWeeklySms(inputs.customers, inputs.prefs).total);
    if (check === "empty") return { error: "errorConfirmEmpty" };
    if (check === "mismatch") return { error: "errorConfirmMismatch" };
  }
  if (!(await setWeeklySmsOn(on === "1"))) return { error: "errorSave" };
  return redirectTo(`/sms?saved=${on}`);
}

/** Owner or manager: a shop's SMS language, and whether it gets the weekly SMS at all. */
export async function saveCustomerSms(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (!canSetCustomerSms(session.profile.role)) return { error: "errorSmsRole" };
  const id = uuidParam.safeParse(formData.get("customer"));
  const lang = parseSmsLang(formData.get("lang"));
  const send = formData.get("send");
  if (!id.success || !lang || (send !== "1" && send !== "0")) return { error: "errorSmsSave" };
  // Reading through RLS proves the customer belongs to this shop.
  if (!(await getCustomer(id.data))) return { error: "errorSmsSave" };
  if (!(await setCustomerSms(id.data, { optedOut: send === "0", lang }))) return { error: "errorSmsSave" };
  return redirectTo(`/customers/${id.data}?sms=saved`);
}
