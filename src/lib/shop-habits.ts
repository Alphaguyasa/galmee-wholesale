import { addisDay, isoToJdn } from "@/lib/galmee/eth-calendar";

/**
 * What a shop usually buys, worked out from its own sales: how often it comes, its main items with the quantity it
 * takes each time, and items it bought regularly but has stopped taking.
 */
export type HabitSale = { at: string; lines: readonly { itemId: string; qty: number; price: number }[] };

export type HabitItem = {
  itemId: string;
  /** Days on which it was bought. */
  times: number;
  qty: number;
  value: number;
  /** The middle quantity of one buying day. */
  usualQty: number;
  lastDay: string;
  daysSince: number;
  /** Middle number of days between two buys; null until there are three. */
  every: number | null;
};

export type ShopHabits = {
  buys: number;
  value: number;
  lastDay: string | null;
  daysSince: number | null;
  every: number | null;
  items: HabitItem[];
  /** Bought regularly before, not taken for more than twice the usual time. The most valuable first. */
  stopped: HabitItem[];
};

/** Fewer buying days than this say nothing about a habit. */
const MIN_TIMES = 3;
/** Never call an item missed before two weeks, however often it was bought. */
const MIN_DAYS = 14;

function middle(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const half = Math.floor(s.length / 2);
  return s.length % 2 ? s[half] : (s[half - 1] + s[half]) / 2;
}

function gap(days: readonly string[]): number | null {
  if (days.length < MIN_TIMES) return null;
  const at = days.map(isoToJdn).sort((a, b) => a - b);
  return Math.round(middle(at.slice(1).map((d, i) => d - at[i])));
}

const last = (all: Iterable<string>) => [...all].reduce((a, b) => (b > a ? b : a));

const tidy = (n: number) => Math.round(n * 1000) / 1000;

export function shopHabits(sales: readonly HabitSale[], today: string): ShopHabits {
  const now = isoToJdn(today);
  const days = new Set<string>();
  const items = new Map<string, { byDay: Map<string, number>; cents: number }>();
  let cents = 0;
  for (const s of sales) {
    const day = addisDay(new Date(s.at));
    days.add(day);
    for (const l of s.lines) {
      const it = items.get(l.itemId) ?? { byDay: new Map<string, number>(), cents: 0 };
      it.byDay.set(day, (it.byDay.get(day) ?? 0) + l.qty);
      it.cents += l.qty * l.price * 100;
      cents += l.qty * l.price * 100;
      items.set(l.itemId, it);
    }
  }
  const list = [...items]
    .map(([itemId, { byDay, cents: c }]): HabitItem => {
      const lastDay = last(byDay.keys());
      return {
        itemId,
        times: byDay.size,
        qty: tidy([...byDay.values()].reduce((a, b) => a + b, 0)),
        value: Math.round(c) / 100,
        usualQty: tidy(middle([...byDay.values()])),
        lastDay,
        daysSince: now - isoToJdn(lastDay),
        every: gap([...byDay.keys()]),
      };
    })
    .sort((a, b) => b.value - a.value || a.itemId.localeCompare(b.itemId));
  const lastDay = days.size ? last(days) : null;
  return {
    buys: days.size,
    value: Math.round(cents) / 100,
    lastDay,
    daysSince: lastDay ? now - isoToJdn(lastDay) : null,
    every: gap([...days]),
    items: list,
    // An item counts as stopped only when the shop itself came back without taking it.
    stopped: list.filter((i) => i.every !== null && i.daysSince > Math.max(MIN_DAYS, 2 * i.every) && lastDay !== null && i.lastDay < lastDay),
  };
}

/** The lines of the last sale that can be sold again now, and the items that cannot because none is left. */
export function sameAgain<T extends { itemId: string; qty: number }>(last: readonly T[], inStock: ReadonlySet<string>): { lines: { item: string; qty: number }[]; missing: string[] } {
  const qty = new Map<string, number>();
  for (const l of last) qty.set(l.itemId, tidy((qty.get(l.itemId) ?? 0) + l.qty));
  const ids = [...qty.keys()];
  return { lines: ids.filter((id) => inStock.has(id)).map((item) => ({ item, qty: qty.get(item)! })), missing: ids.filter((id) => !inStock.has(id)) };
}

export type QuietShop = { customerId: string; days: number; value: number; lastDay: string; daysSince: number; every: number };

/** Shops that came regularly and have now stayed away for more than twice their usual time (at least two weeks). The most valuable first. */
export function quietShops(sales: readonly { customerId: string; at: string; total: number }[], today: string): QuietShop[] {
  const now = isoToJdn(today);
  const shops = new Map<string, { days: Set<string>; cents: number }>();
  for (const s of sales) {
    const shop = shops.get(s.customerId) ?? { days: new Set<string>(), cents: 0 };
    shop.days.add(addisDay(new Date(s.at)));
    shop.cents += Math.round(s.total * 100);
    shops.set(s.customerId, shop);
  }
  return [...shops]
    .flatMap(([customerId, { days, cents }]) => {
      const every = gap([...days]);
      const lastDay = last(days);
      const daysSince = now - isoToJdn(lastDay);
      return every !== null && daysSince > Math.max(MIN_DAYS, 2 * every) ? [{ customerId, days: days.size, value: cents / 100, lastDay, daysSince, every }] : [];
    })
    .sort((a, b) => b.value - a.value || a.customerId.localeCompare(b.customerId));
}
