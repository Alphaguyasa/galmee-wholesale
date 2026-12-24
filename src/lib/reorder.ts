/**
 * The reorder list for the trip to the supplier: items at or under their reorder level, or that will not last two
 * more weeks at the pace of the last two weeks. Suggested quantity: two weeks of sales or twice the reorder level
 * (whichever is more), minus what is on hand; the owner writes the real figure.
 */
export type ReorderInput = { id: string; name: string; unit: string; onHand: number; reorderLevel: number; cost: number };
export type ReorderRow = ReorderInput & { sold14: number; suggest: number; reason: "low" | "fast" };

export function reorderList(items: ReorderInput[], sold14: Map<string, number>): ReorderRow[] {
  const rows: ReorderRow[] = [];
  for (const it of items) {
    const sold = sold14.get(it.id) ?? 0;
    const low = it.reorderLevel > 0 && it.onHand <= it.reorderLevel;
    const fast = sold > 0 && it.onHand < sold; // two weeks sold more than what is left
    if (!low && !fast) continue;
    const target = Math.max(sold, it.reorderLevel * 2);
    const suggest = Math.max(1, Math.ceil(target - Math.max(0, it.onHand)));
    rows.push({ ...it, sold14: sold, suggest, reason: low ? "low" : "fast" });
  }
  // Out of stock first, then the ones that sell most, then by name
  return rows.sort((a, b) => Number(b.onHand <= 0) - Number(a.onHand <= 0) || b.sold14 - a.sold14 || a.name.localeCompare(b.name));
}

/** Money needed at today's cost for the suggested quantities (items without a cost are left out of the sum). */
export function reorderCost(rows: ReorderRow[]): number {
  return Math.round(rows.reduce((s, r) => s + (r.cost > 0 ? r.cost * r.suggest : 0), 0) * 100) / 100;
}

export type PackRule = { pack: string; unit: string; units: number };

/**
 * Loose goods that come out of a carton are not bought by the piece: what is loose and what was sold loose counts as part
 * of the carton, and only the carton stays on the list. A carton of boxes of pieces folds step by step.
 */
export function foldPacks(items: readonly ReorderInput[], sold: ReadonlyMap<string, number>, rules: readonly PackRule[]): { items: ReorderInput[]; sold: Map<string, number> } {
  const left = new Map(items.map((i) => [i.id, { ...i }]));
  const count = new Map(sold);
  // One pack per loose item, the biggest: that is what the supplier sells.
  const packOf = new Map<string, PackRule>();
  for (const r of rules) if (left.has(r.pack) && left.has(r.unit) && r.units > (packOf.get(r.unit)?.units ?? 0)) packOf.set(r.unit, r);
  // From the smallest up: a piece goes into its box before the box goes into its carton.
  const isPack = (id: string) => [...packOf.values()].some((r) => r.pack === id && left.has(r.unit));
  for (let next = [...packOf.values()].find((r) => left.has(r.unit) && !isPack(r.unit)); next; next = [...packOf.values()].find((r) => left.has(r.unit) && !isPack(r.unit))) {
    const [loose, pack] = [left.get(next.unit)!, left.get(next.pack)];
    left.delete(next.unit);
    if (!pack) continue;
    pack.onHand += loose.onHand / next.units;
    count.set(pack.id, (count.get(pack.id) ?? 0) + (count.get(loose.id) ?? 0) / next.units);
  }
  const round = (n: number) => Math.round(n * 10) / 10;
  return { items: [...left.values()].map((i) => ({ ...i, onHand: round(i.onHand) })), sold: new Map([...count].map(([k, v]) => [k, round(v)])) };
}
