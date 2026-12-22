/** Changing many prices at once: the new price for a percentage, and what is about to be saved. Money in cents. */
import { margin } from "@/lib/item-book";
import { parseBirrAmount } from "@/lib/money";
import type { CheckedItem, PriceKind } from "@/lib/price-check";

/** Most prices sent in one request; the screen sends more in several. */
export const PRICE_BATCH = 50;

/** "5", "-2.5", "+3": a percentage between -50 and 200, never 0. */
export function parsePercent(text: string): number | null {
  const v = text.trim().replace(",", ".").replace(/%$/, "").trim();
  if (!/^[+-]?\d{1,3}(\.\d{1,2})?$/.test(v)) return null;
  const n = Number(v);
  return n !== 0 && n >= -50 && n <= 200 ? n : null;
}

/**
 * The price moved by a percentage and rounded to what people really charge: 50 cents under 100 birr, whole birr under
 * 1,000, 5 birr above. It always moves at least one step in the asked direction, so a small raise is never lost.
 */
export function movePrice(price: number, percent: number): number | null {
  if (!(price > 0)) return null;
  const from = Math.round(price * 100);
  const raw = from * (1 + percent / 100);
  const step = raw < 10_000 ? 50 : raw < 100_000 ? 100 : 500;
  let to = Math.round(raw / step) * step;
  if (percent > 0 && to <= from) to = (Math.floor(from / step) + 1) * step;
  if (percent < 0 && to >= from) to = (Math.ceil(from / step) - 1) * step;
  return to > 0 ? to / 100 : null;
}

export type PriceChange = { id: string; kind: PriceKind; shown: number; price: number };
export const priceKey = (id: string, kind: PriceKind) => `${kind}:${id}`;

export type PriceDraft = Record<string, string>;
export type DraftSummary = { changes: PriceChange[]; wrong: string[]; belowCost: string[] };

/** What the typed prices change. An empty box or the same price is no change. */
export function readDraft(items: readonly CheckedItem[], draft: PriceDraft): DraftSummary {
  const out: DraftSummary = { changes: [], wrong: [], belowCost: [] };
  for (const i of items)
    for (const kind of ["retail", "wholesale"] as const) {
      const key = priceKey(i.id, kind);
      const text = draft[key]?.trim();
      const shown = kind === "retail" ? i.retail : i.wholesale;
      if (!text || shown === null) continue;
      const price = parseBirrAmount(text);
      if (price === null) {
        out.wrong.push(key);
        continue;
      }
      if (Math.round(price * 100) === Math.round(shown * 100)) continue;
      out.changes.push({ id: i.id, kind, shown, price });
      if (margin(price, i.cost)?.state === "loss") out.belowCost.push(key);
    }
  return out;
}
