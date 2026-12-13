/**
 * Weekly balance SMS. Every Monday at 09:00 (Addis Ababa) the database queues one SMS for each shop that owes
 * more than MIN_SMS_BALANCE birr, has a phone number and is not marked "no SMS" — but only for businesses whose
 * owner switched it on. Each shop gets its message in its own language (Amharic unless set otherwise).
 *
 * The texts below mirror private.wh_weekly_balance_text in the database so the owner sees exactly what goes out.
 */
export const MIN_SMS_BALANCE = 100;
export const SMS_LANGS = ["am", "om", "en"] as const;
export type SmsLang = (typeof SMS_LANGS)[number];
export const DEFAULT_SMS_LANG: SmsLang = "am";
export const MAX_SMS_CHARS = 300;

export type SmsRole = "owner" | "manager" | "staff" | string;

/** Only the owner turns the weekly SMS on or off for the business: it costs money. */
export function canSwitchWeeklySms(role: SmsRole): boolean {
  return role === "owner";
}

/** The owner or a manager sets a shop's language and "no SMS". */
export function canSetCustomerSms(role: SmsRole): boolean {
  return role === "owner" || role === "manager";
}

export function parseSmsLang(value: unknown): SmsLang | null {
  return typeof value === "string" && (SMS_LANGS as readonly string[]).includes(value) ? (value as SmsLang) : null;
}

/** 1234.5 -> "1,234.50", like to_char(x, 'FM999G999G990D00') in the database. */
export function smsAmount(balance: number): string {
  const fixed = (Math.round(balance * 100) / 100).toFixed(2);
  const [whole, cents] = fixed.split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

export function weeklySmsText(lang: SmsLang, business: string, balance: number): string {
  const amount = smsAmount(balance);
  const text =
    lang === "om"
      ? `${business}: Liqiin keessan amma birrii ${amount}. Galatoomaa.`
      : lang === "en"
        ? `${business}: Your balance with us is ${amount} birr. Thank you.`
        : `${business}፦ ያለብዎት ዱቤ ${amount} ብር ነው። እናመሰግናለን።`;
  return Array.from(text).slice(0, MAX_SMS_CHARS).join("");
}

export type SmsPref = { optedOut: boolean; lang: SmsLang };
export type SmsCandidate = { id: string; phone: string | null; balance: number };

export type WeeklySmsPlan = {
  /** Shops that would get the SMS next Monday, per language. */
  send: Record<SmsLang, number>;
  total: number;
  noPhone: number;
  optedOut: number;
};

/** Who would get next Monday's SMS, using the same rules as the database job (before this week's sends). */
export function planWeeklySms(customers: SmsCandidate[], prefs: Map<string, SmsPref>): WeeklySmsPlan {
  const plan: WeeklySmsPlan = { send: { am: 0, om: 0, en: 0 }, total: 0, noPhone: 0, optedOut: 0 };
  for (const c of customers) {
    if (!(c.balance > MIN_SMS_BALANCE)) continue;
    const pref = prefs.get(c.id);
    if (!c.phone || c.phone.trim() === "") {
      plan.noPhone += 1;
      continue;
    }
    if (pref?.optedOut) {
      plan.optedOut += 1;
      continue;
    }
    plan.send[pref?.lang ?? DEFAULT_SMS_LANG] += 1;
    plan.total += 1;
  }
  return plan;
}

/** The next Monday on or after `today` (YYYY-MM-DD, Addis Ababa date), as YYYY-MM-DD. */
export function nextMonday(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  const dow = d.getUTCDay(); // 0 Sunday .. 6 Saturday
  const add = (8 - dow) % 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}

export type TypedConfirm = "ok" | "empty" | "mismatch";

/**
 * Turning the Monday SMS on sends a message to every listed shop, so the owner types the number of shops shown
 * on the screen before it switches on. Spaces around the number are ignored; Arabic-Indic and full-width digits
 * from other phone keyboards are read as 0-9. The server checks it again against its own fresh count.
 */
export function checkTypedCount(typed: unknown, expected: number): TypedConfirm {
  if (typeof typed !== "string") return "empty";
  const value = typed
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[０-９]/g, (d) => String(d.charCodeAt(0) - 0xff10));
  if (value === "") return "empty";
  if (!/^\d{1,6}$/.test(value)) return "mismatch";
  return Number(value) === expected ? "ok" : "mismatch";
}
