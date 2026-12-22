/**
 * A short statement a shop owner can send from the phone's share sheet (Telegram, WhatsApp, SMS) to a shop that
 * owes: the balance and the latest entries, in the shop's message language. Works without the Telegram bot or
 * SMS credit, and nothing is sent by the app: the owner picks the chat and presses send.
 */
import { formatEthiopianDate } from "./ethiopian-calendar";
import { smsAmount, type SmsLang } from "./weekly-sms";

export const SHARE_ROWS = 5;

export type ShareRow = { isDebt: boolean; amount: number; at: string; isOpening: boolean; isReturn?: boolean };

const WORDS: Record<SmsLang, { owe: (a: string) => string; none: string; latest: string; debt: string; paid: string; opening: string; back: string; birr: (a: string) => string; thanks: string }> = {
  am: {
    owe: (a) => `ያለብዎት ዱቤ፦ ${a} ብር`,
    none: "ምንም ዱቤ የለብዎትም።",
    latest: "የመጨረሻ እንቅስቃሴዎች፦",
    debt: "ዱቤ",
    paid: "ክፍያ",
    opening: "የቆየ ዱቤ",
    back: "የተመለሰ ዕቃ",
    birr: (a) => `${a} ብር`,
    thanks: "እናመሰግናለን።",
  },
  om: {
    owe: (a) => `Liqiin keessan amma: birrii ${a}`,
    none: "Liqiin isin irra hin jiru.",
    latest: "Sochii dhumaa:",
    debt: "Liqii",
    paid: "Kaffaltii",
    opening: "Liqii duraa",
    back: "Meeshaa deebi'e",
    birr: (a) => `birrii ${a}`,
    thanks: "Galatoomaa.",
  },
  en: {
    owe: (a) => `Your balance with us: ${a} birr`,
    none: "You owe nothing.",
    latest: "Latest entries:",
    debt: "Credit",
    paid: "Paid",
    opening: "Opening balance",
    back: "Goods returned",
    birr: (a) => `${a} birr`,
    thanks: "Thank you.",
  },
};

/** One line per row; never more than SHARE_ROWS rows, newest first. */
export function statementShareText(input: { lang: SmsLang; business: string; shop: string; balance: number; rows: ShareRow[] }): string {
  const w = WORDS[input.lang];
  const head = `${input.business.trim()} → ${input.shop.trim()}`;
  if (!(input.balance > 0)) return [head, w.none, w.thanks].join("\n");
  const latest = [...input.rows]
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, SHARE_ROWS)
    .map((r) => `• ${formatEthiopianDate(r.at, input.lang, { era: false })} · ${r.isOpening ? w.opening : r.isReturn ? w.back : r.isDebt ? w.debt : w.paid} ${w.birr(smsAmount(r.amount))}`);
  return [head, w.owe(smsAmount(input.balance)), ...(latest.length ? ["", w.latest, ...latest] : []), "", w.thanks].join("\n");
}
