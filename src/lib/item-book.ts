import { typedNumber } from "@/lib/galmee/typed-number";

/**
 * Pure rules for an item's own page: what one unit earns, what a stock movement was, and which
 * selling-price changes the change log holds. Money is compared in cents.
 */
const cents = (n: number) => Math.round(n * 100);

/** Below this share of the cost a price is called thin: one damaged carton eats it. Wholesale lives on small margins. */
export const THIN_PERCENT = 3;

export type Margin = { earned: number; percent: number; state: "loss" | "thin" | "ok" };

/** What one unit earns at this price. Null when the cost is not known (0). */
export function margin(price: number, cost: number): Margin | null {
  if (!Number.isFinite(price) || !Number.isFinite(cost) || price < 0 || cost <= 0) return null;
  const earned = cents(price) - cents(cost);
  const percent = Math.round((earned / cents(cost)) * 1000) / 10;
  const state = earned < 0 ? "loss" : earned * 100 < cents(cost) * THIN_PERCENT ? "thin" : "ok";
  return { earned: earned / 100, percent, state };
}

/** Typed quantity ("12", "7,5") as a number with at most 3 decimals, or null. */
export function parseQty(text: string): number | null {
  const n = typedNumber(text, 3);
  return n !== null && n < 10_000_000 ? n : null;
}

export const MOVEMENT_KINDS = ["received", "sold", "damaged", "expired", "own_use", "returned", "count", "brought_back", "opened", "other"] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

/**
 * Sales are stored as a positive "out"; corrections carry their own sign, with the reason
 * written as "out:damaged" by Take out and "count" by a corrected count.
 */
export function describeMovement(m: { type: string; qty: number; reason: string | null }): { kind: MovementKind; change: number } {
  if (m.type === "in") return { kind: m.reason === "return" ? "brought_back" : "received", change: m.qty };
  if (m.type === "out") return { kind: "sold", change: -Math.abs(m.qty) };
  const reason = (m.reason ?? "").replace(/^out:/, "");
  // A pack opened, or taken back: what left as cartons is there as pieces.
  if (reason === "opened" || reason === "opened_back") return { kind: "opened", change: m.qty };
  const known = MOVEMENT_KINDS.find((k) => k === reason && k !== "received" && k !== "sold" && k !== "brought_back");
  return { kind: known ?? "other", change: m.qty };
}

export type PriceChange = { at: string; userId: string | null; from: number; to: number };

function priceIn(row: unknown): number | null {
  if (!row || typeof row !== "object" || !("price" in row)) return null;
  const raw = (row as { price: unknown }).price;
  const n = raw === null || raw === "" ? Number.NaN : Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Picks the selling-price changes out of the change log, keeping its order. */
export function priceChanges(rows: { created_at: string; user_id: string | null; before: unknown; after: unknown }[]): PriceChange[] {
  return rows.flatMap((r) => {
    const from = priceIn(r.before);
    const to = priceIn(r.after);
    return from === null || to === null || cents(from) === cents(to) ? [] : [{ at: r.created_at, userId: r.user_id, from, to }];
  });
}
