/** What sold around the same feast last year against what is in the store now: the list for the trip to the supplier. */
/** A wholesaler buys earlier than a shop: five weeks before the feast. */
export const PLAN_DAYS = 35;

export type HolidayItem = { id: string; name: string; unit: string; onHand: number; cost: number };
export type HolidayRow = HolidayItem & { sold: number; missing: number };

/** Every item that sold then: what is short first (most money first), then what there is enough of, by what sold. */
export function holidayList(items: readonly HolidayItem[], sold: ReadonlyMap<string, number>): HolidayRow[] {
  return items
    .flatMap((i): HolidayRow[] => {
      const n = Math.round((sold.get(i.id) ?? 0) * 1000) / 1000;
      return n > 0 ? [{ ...i, sold: n, missing: Math.max(0, Math.ceil(n - Math.max(0, i.onHand))) }] : [];
    })
    .sort((a, b) => Number(b.missing > 0) - Number(a.missing > 0) || b.missing * b.cost - a.missing * a.cost || b.sold - a.sold || a.name.localeCompare(b.name));
}

/** What the missing goods cost at today's cost, and how many of them have no cost written down. */
export function holidayCost(rows: readonly HolidayRow[]): { total: number; withoutCost: number } {
  const short = rows.filter((r) => r.missing > 0);
  return { total: Math.round(short.reduce((s, r) => s + r.missing * r.cost, 0) * 100) / 100, withoutCost: short.filter((r) => !(r.cost > 0)).length };
}
