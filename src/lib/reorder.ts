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
