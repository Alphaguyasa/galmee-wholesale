/** Goods bought by the carton and also sold by the piece: the rules that need no database. */

/** A pack that opens into a loose item: "1 of `id` is `units` of the loose one". */
export type PackOf = { id: string; name: string; unit: string; units: number; onHand: number };

export const MAX_UNITS = 10_000;

export type PackError = "errorQty" | "errorUnits" | "errorNoStock" | "errorSold" | "errorCircle" | "errorRole" | "errorLocked" | "errorSave";

/** Whole packs to open so that `wanted` loose ones are there; never more than are in the store. 0 when none is needed. */
export function packsToOpen(wanted: number, loose: number, pack: Pick<PackOf, "units" | "onHand">): number {
  const missing = wanted - loose;
  if (!(missing > 0) || pack.units < 1) return 0;
  return Math.min(Math.ceil(missing / pack.units), Math.floor(pack.onHand));
}

/** The pack to open for a loose item that runs short: one that is in the store, the smallest first. */
export function packFor(packs: readonly PackOf[]): PackOf | undefined {
  return packs.filter((p) => p.onHand >= 1).sort((a, b) => a.units - b.units)[0];
}

export function packError(message: string): PackError {
  if (/^bad_qty|^client_ref/.test(message)) return "errorQty";
  if (/^bad_units/.test(message)) return "errorUnits";
  if (/^insufficient_stock/.test(message)) return "errorNoStock";
  if (/^already_sold/.test(message)) return "errorSold";
  if (/^pack_circle/.test(message)) return "errorCircle";
  if (/^not_allowed/.test(message)) return "errorRole";
  if (/^(locked|paused)$/.test(message)) return "errorLocked";
  return "errorSave";
}

/** Where to go after opening: back to the sale it was needed for, or to the item. Only our own two sale screens. */
export function packReturn(from: unknown, packId: string): string {
  if (from === "cash") return "/cash/sell";
  if (typeof from === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(from)) return `/customers/${from}/sell`;
  return `/items/${packId}`;
}
