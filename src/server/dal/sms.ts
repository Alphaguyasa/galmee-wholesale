import "server-only";
import { createClient } from "@/lib/supabase/server";
import { readAllPages } from "@/lib/staff-collections";
import { DEFAULT_SMS_LANG, MIN_SMS_BALANCE, parseSmsLang, type SmsCandidate, type SmsLang, type SmsPref } from "@/lib/weekly-sms";

/**
 * Weekly balance SMS settings (wh_sms_settings, one row per business) and per-shop choices (wh_customer_sms).
 * Everything goes through RLS: only the owner can switch the business on or off; owner or manager set a shop's
 * language and "no SMS"; other businesses' rows are invisible.
 */

export async function getWeeklySmsOn(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("wh_sms_settings").select("weekly_balance_on").maybeSingle();
  if (error) throw new Error("sms_settings_load_failed");
  return data?.weekly_balance_on ?? false;
}

export async function setWeeklySmsOn(on: boolean): Promise<boolean> {
  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase.from("wh_sms_settings").select("tenant_id").maybeSingle();
  if (readError) return false;
  const { error } = existing
    ? await supabase.from("wh_sms_settings").update({ weekly_balance_on: on }).eq("tenant_id", existing.tenant_id)
    : await supabase.from("wh_sms_settings").insert({ weekly_balance_on: on });
  return !error;
}

function toPref(row: { opted_out: boolean; lang: string }): SmsPref {
  return { optedOut: row.opted_out, lang: parseSmsLang(row.lang) ?? DEFAULT_SMS_LANG };
}

export async function getCustomerSms(customerId: string): Promise<SmsPref> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("wh_customer_sms")
    .select("opted_out, lang")
    .eq("customer_id", customerId)
    .maybeSingle();
  if (error) throw new Error("customer_sms_load_failed");
  return data ? toPref(data) : { optedOut: false, lang: DEFAULT_SMS_LANG };
}

export async function setCustomerSms(customerId: string, pref: { optedOut: boolean; lang: SmsLang }): Promise<boolean> {
  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("wh_customer_sms")
    .select("customer_id")
    .eq("customer_id", customerId)
    .maybeSingle();
  if (readError) return false;
  const values = { opted_out: pref.optedOut, lang: pref.lang };
  const { error } = existing
    ? await supabase.from("wh_customer_sms").update(values).eq("customer_id", customerId)
    : await supabase.from("wh_customer_sms").insert({ customer_id: customerId, ...values });
  return !error;
}

const PAGE = 1000;
const MAX_ROWS = 20_000;

/** The language and "no SMS" of every shop that has a choice written down. */
export async function listSmsPrefs(): Promise<Map<string, SmsPref>> {
  const supabase = await createClient();
  const { data, error } = await readAllPages<{ customer_id: string; opted_out: boolean; lang: string }>(
    (from, to) => supabase.from("wh_customer_sms").select("customer_id, opted_out, lang").order("customer_id").range(from, to),
    PAGE,
    MAX_ROWS,
  );
  if (error || !data) throw new Error("sms_prefs_load_failed");
  return new Map(data.map((r) => [r.customer_id, toPref(r)]));
}

/** Shops owing more than the SMS minimum, and every shop's SMS choice, for the "next Monday" preview. */
export async function getWeeklySmsInputs(): Promise<{ customers: SmsCandidate[]; prefs: Map<string, SmsPref> }> {
  const supabase = await createClient();
  const [debtors, prefs] = await Promise.all([
    readAllPages<{ customer_id: string | null; phone: string | null; balance: number | null }>(
      (from, to) =>
        supabase
          .from("customer_balances")
          .select("customer_id, phone, balance")
          .gt("balance", MIN_SMS_BALANCE)
          .order("customer_id")
          .range(from, to),
      PAGE,
      MAX_ROWS,
    ),
    listSmsPrefs(),
  ]);
  if (debtors.error || !debtors.data) throw new Error("sms_preview_load_failed");
  return {
    customers: debtors.data.flatMap((r) => (r.customer_id ? [{ id: r.customer_id, phone: r.phone, balance: r.balance ?? 0 }] : [])),
    prefs,
  };
}
