import type { PromiseState } from "./promise";

/** One shop's overdue split, as the ageing view gives it. */
export type RoundAgeing = {
  id: string;
  name: string;
  phone: string | null;
  days0To30: number;
  days31To60: number;
  daysOver60: number;
  total: number;
  oldestDays: number;
};

/** The shop's open promise (at most one per shop). */
export type RoundPromise = {
  id: string;
  customerId: string;
  name: string;
  phone: string | null;
  promisedOn: string;
  amount: number | null;
  owedAtPromise: number;
  owedNow: number;
  state: PromiseState;
  daysLate: number;
};

/**
 * Why a shop is where it is on today's round:
 * - `due_today`: promised to pay today, so it goes first;
 * - `broken`: the promised day passed without the payment;
 * - `overdue`: owes money and made no promise;
 * - `promised`: promised a later day, so it waits until then.
 */
export type RoundReason = "due_today" | "broken" | "overdue" | "promised";

export type RoundStop = {
  customerId: string;
  name: string;
  phone: string | null;
  owed: number;
  reason: RoundReason;
  /** Null when the shop has no open promise. */
  promise: RoundPromise | null;
  /** Null when the shop is outside the ageing list (it then shows only what it owes now). */
  ageing: RoundAgeing | null;
};

const RANK: Record<RoundReason, number> = { due_today: 0, broken: 1, overdue: 2, promised: 3 };

function reasonFor(promise: RoundPromise | null): RoundReason {
  if (!promise) return "overdue";
  if (promise.state === "due_today") return "due_today";
  if (promise.state === "broken") return "broken";
  return "promised";
}

/**
 * Today's collection round: promises due today on top, then broken promises (most owed first),
 * then the overdue shops in the ageing order they came in, and last the shops that promised a later
 * day (soonest first). Promises that are not open (kept, replaced) are ignored; a promise whose shop
 * now owes nothing is dropped. Every shop appears once.
 */
export function planRound(ageing: readonly RoundAgeing[], promises: readonly RoundPromise[]): RoundStop[] {
  const open = new Map<string, RoundPromise>();
  for (const p of promises) {
    if (p.state === "kept" || p.state === "replaced") continue;
    if (!open.has(p.customerId)) open.set(p.customerId, p);
  }

  const stops: RoundStop[] = [];
  const seen = new Set<string>();
  for (const a of ageing) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    const promise = open.get(a.id) ?? null;
    stops.push({
      customerId: a.id,
      name: a.name,
      phone: a.phone,
      owed: a.total,
      reason: reasonFor(promise),
      promise,
      ageing: a,
    });
  }
  for (const p of open.values()) {
    if (seen.has(p.customerId) || p.owedNow <= 0) continue;
    seen.add(p.customerId);
    stops.push({
      customerId: p.customerId,
      name: p.name,
      phone: p.phone,
      owed: p.owedNow,
      reason: reasonFor(p),
      promise: p,
      ageing: null,
    });
  }

  const order = new Map(stops.map((s, i) => [s.customerId, i]));
  return stops.sort((x, y) => {
    const byRank = RANK[x.reason] - RANK[y.reason];
    if (byRank !== 0) return byRank;
    if (x.reason === "broken") return y.owed - x.owed || (order.get(x.customerId) ?? 0) - (order.get(y.customerId) ?? 0);
    if (x.reason === "promised" && x.promise && y.promise && x.promise.promisedOn !== y.promise.promisedOn) {
      return x.promise.promisedOn < y.promise.promisedOn ? -1 : 1;
    }
    return (order.get(x.customerId) ?? 0) - (order.get(y.customerId) ?? 0);
  });
}

/** How many stops need a visit or a call today (everything except shops that promised a later day). */
export function stopsToday(stops: readonly RoundStop[]): number {
  return stops.filter((s) => s.reason !== "promised").length;
}
