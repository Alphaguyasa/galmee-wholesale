import type { RoundStop } from "./collection";
import { formatEthiopianDate } from "./ethiopian-calendar";
import { smsAmount, type SmsLang, type SmsPref } from "./weekly-sms";

/** Reminders to shops from the seller's own phone, each in the language that shop reads. */
export type ShopMessageKind = "today" | "tomorrow" | "broken" | "old" | "other";
export const OLD_DAYS = 30;

const DAY = 86_400_000;
const nextDay = (iso: string) => new Date(Date.parse(iso) + DAY).toISOString().slice(0, 10);
/** The Monday of the week: a shop without a promise shows as "not sent" again next week. */
const weekOf = (iso: string) => new Date(Date.parse(iso) - ((new Date(iso).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);

/** What to write to a shop today; null for one that promised a later day than tomorrow. */
export function messageKind(s: RoundStop, today: string): ShopMessageKind | null {
  if (s.reason === "due_today") return "today";
  if (s.reason === "broken") return "broken";
  if (s.reason === "promised") return s.promise?.promisedOn === nextDay(today) ? "tomorrow" : null;
  return (s.ageing?.oldestDays ?? 0) > OLD_DAYS ? "old" : "other";
}

export type ShopMessage = { id: string; kind: ShopMessageKind; key: string; name: string; phone: string | null; lang: SmsLang; owed: number; stop: RoundStop };

/** Everyone to write to, in the order of the round. A shop that asked for no SMS is left out and only counted. */
export function shopMessages(stops: readonly RoundStop[], prefs: ReadonlyMap<string, SmsPref>, today: string, usual: SmsLang): { messages: ShopMessage[]; optedOut: number } {
  let optedOut = 0;
  const messages = stops.flatMap((s): ShopMessage[] => {
    const kind = messageKind(s, today);
    if (!kind || !(s.owed > 0)) return [];
    const pref = prefs.get(s.customerId);
    if (pref?.optedOut) {
      optedOut++;
      return [];
    }
    const about = s.promise ? `${kind}:${s.promise.promisedOn}${kind === "broken" ? `:${weekOf(today)}` : ""}` : `owed:${weekOf(today)}`;
    return [{ id: s.customerId, kind, key: `${about}:${s.customerId}:${s.owed}`, name: s.name, phone: s.phone, lang: pref?.lang ?? usual, owed: s.owed, stop: s }];
  });
  return { messages, optedOut };
}

const clip = (s: string, n: number) => (s.trim().length > n ? `${s.trim().slice(0, n - 1)}…` : s.trim());

type Parts = { amount: string; all: string; day: string; days: number };
const TEXT: Record<SmsLang, Record<ShopMessageKind, (p: Parts) => string> & { hello: (business: string, shop: string) => string; thanks: string }> = {
  en: {
    hello: (b, s) => `${b}: Hello ${s},`,
    today: (p) => `today, ${p.day}, is the day you said you would pay ${p.amount} birr. We are expecting you.`,
    tomorrow: (p) => `a reminder that you said you would pay ${p.amount} birr tomorrow, ${p.day}.`,
    broken: (p) => `you said you would pay ${p.amount} birr on ${p.day}. You still owe ${p.all} birr. When can we come for it?`,
    old: (p) => `you owe us ${p.all} birr, the oldest part for ${p.days} days. When can we come for it?`,
    other: (p) => `you owe us ${p.all} birr. Please pay when you can.`,
    thanks: "Thank you.",
  },
  am: {
    hello: (b, s) => `${b}፦ ሰላም ${s}፣`,
    today: (p) => `ዛሬ ${p.day} ${p.amount} ብር ለመክፈል ቃል የገቡበት ቀን ነው። እንጠብቅዎታለን።`,
    tomorrow: (p) => `ነገ ${p.day} ${p.amount} ብር ለመክፈል ቃል መግባትዎን ለማስታወስ ነው።`,
    broken: (p) => `${p.day} ${p.amount} ብር ለመክፈል ቃል ገብተው ነበር። አሁንም ${p.all} ብር ዕዳ አለ። መቼ እንምጣ?`,
    old: (p) => `ያለብዎት ዱቤ ${p.all} ብር ነው፤ የቆየው ክፍል ${p.days} ቀን ሆኖታል። መቼ እንምጣ?`,
    other: (p) => `ያለብዎት ዱቤ ${p.all} ብር ነው። ሲመችዎ እንዲከፍሉን እንጠይቃለን።`,
    thanks: "እናመሰግናለን።",
  },
  om: {
    hello: (b, s) => `${b}: Akkam ${s},`,
    today: (p) => `har'a, ${p.day}, guyyaa birrii ${p.amount} kaffaluuf waadaa galtani dha. Isin eeggachaa jirra.`,
    tomorrow: (p) => `boru, ${p.day}, birrii ${p.amount} kaffaluuf waadaa galuu keessan yaadachiisuuf.`,
    broken: (p) => `${p.day} birrii ${p.amount} kaffaluuf waadaa galtanii turtan. Ammas liqiin birrii ${p.all} jira. Yoom haa dhufnu?`,
    old: (p) => `liqiin keessan birrii ${p.all} dha; kan duraa guyyaa ${p.days} ta'eera. Yoom haa dhufnu?`,
    other: (p) => `liqiin keessan birrii ${p.all} dha. Yeroo isinii mijatutti nuuf kaffalaa.`,
    thanks: "Galatoomaa.",
  },
};

export function shopMessageText(m: ShopMessage, business: string): string {
  const w = TEXT[m.lang];
  const p = m.stop.promise;
  const parts: Parts = {
    // A promise without a sum means everything owed.
    amount: smsAmount(Math.min(p?.amount ?? m.owed, m.owed)),
    all: smsAmount(m.owed),
    day: p ? formatEthiopianDate(p.promisedOn, m.lang, { era: false }) : "",
    days: m.stop.ageing?.oldestDays ?? 0,
  };
  return `${w.hello(clip(business, 60), clip(m.name, 40))} ${w[m.kind](parts)} ${w.thanks}`;
}
