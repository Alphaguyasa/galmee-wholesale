/**
 * Which selling or wholesale prices no longer fit what the last delivery cost, and a price that would.
 * Each item is judged on both prices; one row per price that needs a look.
 */
import { margin } from "@/lib/item-book";

export type CheckedItem = { id: string; name: string; unit: string; cost: number; retail: number; wholesale: number | null };
export type PriceKind = "retail" | "wholesale";
export type PriceProblem = {
  id: string;
  name: string;
  unit: string;
  kind: PriceKind;
  price: number;
  cost: number;
  /** "none": no selling price at all. */
  state: "none" | "loss" | "thin";
  earned: number;
  suggested: number | null;
};

/** Fewer priced items than this say nothing about how the business usually prices. */
const MIN_FOR_USUAL = 5;

/** The markup usually taken: the middle one of all prices above cost. 0.08 = 8%. */
export function usualMarkup(pairs: readonly { price: number; cost: number }[]): number | null {
  const marks = pairs
    .filter((p) => p.cost > 0 && p.price > p.cost)
    .map((p) => (p.price - p.cost) / p.cost)
    .sort((a, b) => a - b);
  if (marks.length < MIN_FOR_USUAL) return null;
  const mid = Math.floor(marks.length / 2);
  return marks.length % 2 ? marks[mid] : (marks[mid - 1] + marks[mid]) / 2;
}

/** Cost plus the usual markup, rounded up: 50 cents under 100 birr, whole birr under 1,000, 5 birr above. */
export function suggestPrice(cost: number, markup: number | null): number | null {
  if (markup === null || !(cost > 0)) return null;
  const raw = Math.round(cost * (1 + markup) * 100);
  const step = raw < 10_000 ? 50 : raw < 100_000 ? 100 : 500;
  return (Math.ceil(raw / step) * step) / 100;
}

export function findPriceProblems(items: readonly CheckedItem[]): { problems: PriceProblem[]; markup: Record<PriceKind, number | null> } {
  const markup = {
    retail: usualMarkup(items.map((i) => ({ price: i.retail, cost: i.cost }))),
    wholesale: usualMarkup(items.flatMap((i) => (i.wholesale === null ? [] : [{ price: i.wholesale, cost: i.cost }]))),
  };
  const problems: PriceProblem[] = [];
  const look = (i: CheckedItem, kind: PriceKind, price: number) => {
    const m = margin(price, i.cost);
    const state = kind === "retail" && !(price > 0) ? "none" : m && m.state !== "ok" ? m.state : null;
    if (!state) return;
    problems.push({ id: i.id, name: i.name, unit: i.unit, kind, price, cost: i.cost, state, earned: m?.earned ?? 0, suggested: suggestPrice(i.cost, markup[kind]) });
  };
  for (const i of items) {
    look(i, "retail", i.retail);
    if (i.wholesale !== null) look(i, "wholesale", i.wholesale);
  }
  const rank = { none: 0, loss: 1, thin: 2 } as const;
  const share = (p: PriceProblem) => (p.cost > 0 ? p.earned / p.cost : 0);
  problems.sort((a, b) => rank[a.state] - rank[b.state] || share(a) - share(b));
  return { problems, markup };
}
