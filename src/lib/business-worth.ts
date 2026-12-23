/**
 * Where the owner's money is today: goods in the store and debts in the book. Goods are counted at what each delivery
 * cost, not at the selling price, because the earnings are not there before they are sold. Sums in whole cents.
 */
export type WorthItem = { id: string; price: number; batches: readonly { qty: number; cost: number; expiryDay: string | null }[] };

export type WorthRow = { id: string; qty: number; /** At cost; null when no delivery on the shelf has a cost. */ cost: number | null; /** At today's selling price. */ sells: number };

export type Worth = {
  /** Goods in the store at cost. */
  stock: number;
  /** The same goods at today's selling prices, without those whose cost is not known. */
  stockSells: number;
  /** Goods on the shelf without a recorded cost: how many items, and their selling value. */
  unknown: { items: number; sells: number };
  /** Goods past their expiry day, at cost: part of `stock`. */
  expired: number;
  owed: number;
  total: number;
  rows: WorthRow[];
};

const cents = (n: number) => Math.round(n * 100);

/** `today` is an Addis Ababa day; goods can still be sold on their expiry day. */
export function businessWorth(items: readonly WorthItem[], owed: number, today: string): Worth {
  let stock = 0;
  let stockSells = 0;
  let unknownSells = 0;
  let expired = 0;
  const unknownItems = new Set<string>();
  const rows: WorthRow[] = [];
  for (const item of items) {
    let qty = 0;
    let cost = 0;
    let sells = 0;
    let known = false;
    for (const b of item.batches) {
      if (!(b.qty > 0)) continue;
      const atPrice = cents(b.qty * item.price);
      qty += b.qty;
      sells += atPrice;
      if (b.cost > 0) {
        const atCost = cents(b.qty * b.cost);
        known = true;
        cost += atCost;
        stockSells += atPrice;
        if (b.expiryDay !== null && b.expiryDay < today) expired += atCost;
      } else {
        unknownItems.add(item.id);
        unknownSells += atPrice;
      }
    }
    if (qty === 0) continue;
    stock += cost;
    rows.push({ id: item.id, qty: Math.round(qty * 1000) / 1000, cost: known ? cost / 100 : null, sells: sells / 100 });
  }
  rows.sort((a, b) => (b.cost ?? -1) - (a.cost ?? -1) || b.sells - a.sells);
  return {
    stock: stock / 100,
    stockSells: stockSells / 100,
    unknown: { items: unknownItems.size, sells: unknownSells / 100 },
    expired: expired / 100,
    owed,
    total: (stock + cents(owed)) / 100,
    rows,
  };
}

/** A part of the whole in whole percent; a part that is there never reads 0, nor 100 while something else is there too. */
export function sharePercent(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  if (part >= whole) return 100;
  return Math.min(99, Math.max(1, Math.round((part / whole) * 100)));
}
