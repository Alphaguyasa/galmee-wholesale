/**
 * Retail / wholesale dual price. An item's core price is the retail price; an item may also have a wholesale
 * price, and a customer may be flagged as a wholesale buyer. A sale to a flagged customer uses the wholesale
 * price where the item has one.
 *
 * Until the shared sale RPC accepts app prices from staff, only the owner or a manager can sell at the
 * wholesale price; staff sell at the retail price (the database would refuse anything else).
 */
export type PriceRole = "owner" | "manager" | "staff" | string;
export type PriceKind = "retail" | "wholesale";

export const MAX_WHOLESALE_PRICE = 100_000_000;

export function canSetWholesale(role: PriceRole): boolean {
  return role === "owner" || role === "manager";
}

/** Who may record a sale at the wholesale price today. */
export function canSellWholesale(role: PriceRole): boolean {
  return role === "owner" || role === "manager";
}

export function effectivePrice(input: {
  retail: number;
  wholesale: number | null | undefined;
  wholesaleCustomer: boolean;
  role: PriceRole;
}): { price: number; kind: PriceKind } {
  if (input.wholesaleCustomer && input.wholesale != null && canSellWholesale(input.role)) {
    return { price: input.wholesale, kind: "wholesale" };
  }
  return { price: input.retail, kind: "retail" };
}

/**
 * The wholesale price typed on the item page. Empty means "no wholesale price" (null).
 * Accepts "1,250.50"; refuses negatives, more than 2 decimals and silly sizes.
 */
export function parseWholesalePrice(raw: string): { ok: true; price: number | null } | { ok: false } {
  const s = raw.trim().replace(/,/g, "");
  if (s === "") return { ok: true, price: null };
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { ok: false };
  const n = Number(s);
  if (!Number.isFinite(n) || n > MAX_WHOLESALE_PRICE) return { ok: false };
  return { ok: true, price: n };
}

/** How much a wholesale buyer saves per unit, as a whole percent (null when not cheaper). */
export function discountPercent(retail: number, wholesale: number | null): number | null {
  if (wholesale == null || retail <= 0 || wholesale >= retail) return null;
  return Math.round(((retail - wholesale) / retail) * 100);
}
