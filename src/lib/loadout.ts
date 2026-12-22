/**
 * The delivery load-out sheet for one day: what to put on the truck (every item summed over the day's sales to
 * shops) and, per shop, what to hand over and the amount of each sale. Shops come in the order their first sale was
 * made, so the earliest order is delivered first; the driver can renumber on paper.
 */
export type LoadoutSale = {
  saleId: string;
  customerId: string;
  customerName: string;
  createdAt: string;
  total: number;
  paid: number;
  lines: { itemId: string; qty: number }[];
};
export type LoadoutItem = { itemId: string; name: string; unit: string };
export type PickLine = LoadoutItem & { qty: number; shops: number };
export type Drop = {
  customerId: string;
  customerName: string;
  saleCount: number;
  total: number;
  unpaid: number;
  lines: (LoadoutItem & { qty: number })[];
};
export type Loadout = { pick: PickLine[]; drops: Drop[]; total: number; unpaid: number };

const round = (n: number) => Math.round(n * 1000) / 1000;
const money = (n: number) => Math.round(n * 100) / 100;

/** The day's sales without what has come back of them since; a sale that came back whole is left out. */
export function withoutReturned(sales: LoadoutSale[], returns: readonly { saleId: string; total: number; moneyBack: number; lines: readonly { itemId: string; qty: number }[] }[]): LoadoutSale[] {
  if (returns.length === 0) return sales;
  return sales.flatMap((s) => {
    const back = returns.filter((r) => r.saleId === s.saleId);
    if (back.length === 0) return [s];
    const gone = new Map<string, number>();
    for (const l of back.flatMap((r) => r.lines)) gone.set(l.itemId, round((gone.get(l.itemId) ?? 0) + l.qty));
    const lines = s.lines.flatMap((l) => {
      const off = Math.min(l.qty, gone.get(l.itemId) ?? 0);
      gone.set(l.itemId, round((gone.get(l.itemId) ?? 0) - off));
      return round(l.qty - off) > 0 ? [{ ...l, qty: round(l.qty - off) }] : [];
    });
    if (lines.length === 0) return [];
    const total = money(s.total - back.reduce((n, r) => n + r.total, 0));
    return [{ ...s, lines, total, paid: money(s.paid - back.reduce((n, r) => n + r.moneyBack, 0)) }];
  });
}

export function buildLoadout(sales: LoadoutSale[], items: Map<string, LoadoutItem>): Loadout {
  const sorted = [...sales].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.saleId.localeCompare(b.saleId));
  const pick = new Map<string, { qty: number; shops: Set<string> }>();
  const drops = new Map<string, { d: Drop; lines: Map<string, number> }>();
  for (const s of sorted) {
    const drop = drops.get(s.customerId) ?? {
      d: { customerId: s.customerId, customerName: s.customerName, saleCount: 0, total: 0, unpaid: 0, lines: [] },
      lines: new Map<string, number>(),
    };
    drop.d.saleCount += 1;
    drop.d.total = money(drop.d.total + s.total);
    drop.d.unpaid = money(drop.d.unpaid + Math.max(0, s.total - s.paid));
    for (const l of s.lines) {
      if (!(l.qty > 0)) continue;
      drop.lines.set(l.itemId, round((drop.lines.get(l.itemId) ?? 0) + l.qty));
      const p = pick.get(l.itemId) ?? { qty: 0, shops: new Set<string>() };
      p.qty = round(p.qty + l.qty);
      p.shops.add(s.customerId);
      pick.set(l.itemId, p);
    }
    drops.set(s.customerId, drop);
  }
  const item = (id: string): LoadoutItem => items.get(id) ?? { itemId: id, name: "?", unit: "" };
  const pickLines = [...pick].map(([id, p]) => ({ ...item(id), qty: p.qty, shops: p.shops.size }))
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  const dropList = [...drops.values()].map(({ d, lines }) => ({
    ...d,
    lines: [...lines].map(([id, qty]) => ({ ...item(id), qty })).sort((a, b) => a.name.localeCompare(b.name)),
  }));
  return {
    pick: pickLines,
    drops: dropList,
    total: money(dropList.reduce((s, d) => s + d.total, 0)),
    unpaid: money(dropList.reduce((s, d) => s + d.unpaid, 0)),
  };
}
