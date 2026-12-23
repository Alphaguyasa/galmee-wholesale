import { describe, expect, it } from "vitest";
import type { RoundPromise, RoundStop } from "./collection";
import { messageKind, shopMessages, shopMessageText } from "./shop-messages";

const today = "2026-12-23";
const promise = (promisedOn: string, amount: number | null, state: RoundPromise["state"]): RoundPromise => ({ id: "p", customerId: "x", name: "x", phone: null, promisedOn, amount, owedAtPromise: 900, owedNow: 900, state, daysLate: 0 });
const stop = (id: string, reason: RoundStop["reason"], more: Partial<RoundStop> = {}): RoundStop => ({ customerId: id, name: `Shop ${id}`, phone: "0911000001", owed: 900, reason, promise: null, ageing: null, ...more });
const aged = (oldestDays: number) => ({ id: "x", name: "x", phone: null, days0To30: 0, days31To60: 0, daysOver60: 0, total: 900, oldestDays });

const stops = [
  stop("a", "due_today", { promise: promise(today, 500, "due_today") }),
  stop("b", "broken", { promise: promise("2026-12-20", null, "broken") }),
  stop("c", "overdue", { ageing: aged(45) }),
  stop("d", "overdue", { ageing: aged(30) }),
  stop("e", "promised", { promise: promise("2026-12-24", 5000, "waiting") }),
  stop("f", "promised", { promise: promise("2026-12-25", 100, "waiting") }),
];

describe("messages to shops", () => {
  it("knows why each shop is written to; a later promise is left in peace", () => {
    expect(stops.map((s) => messageKind(s, today))).toEqual(["today", "broken", "old", "other", "tomorrow", null]);
  });
  it("leaves out who asked for no SMS and writes in the shop's language", () => {
    const { messages, optedOut } = shopMessages(stops, new Map([["a", { optedOut: true, lang: "am" as const }], ["c", { optedOut: false, lang: "om" as const }]]), today, "am");
    expect(optedOut).toBe(1);
    expect(messages.map((m) => [m.id, m.lang])).toEqual([["b", "am"], ["c", "om"], ["d", "am"], ["e", "am"]]);
  });
  it("a new week, another sum or another promise is another message; the same day is not", () => {
    const keys = (day: string, owed = 900) => shopMessages([stop("c", "overdue", { ageing: aged(45), owed })], new Map(), day, "am").messages[0].key;
    expect(keys("2026-12-21")).toBe(keys("2026-12-27"));
    expect(keys("2026-12-28")).not.toBe(keys("2026-12-27"));
    expect(keys(today, 800)).not.toBe(keys(today));
  });
  it("says the promised sum, never more than is owed", () => {
    const { messages } = shopMessages(stops, new Map(), today, "en");
    const text = Object.fromEntries(messages.map((m) => [m.id, shopMessageText(m, "Kedir Trading")]));
    expect(text.a).toBe("Kedir Trading: Hello Shop a, today, Tahsas 14, 2019, is the day you said you would pay 500.00 birr. We are expecting you. Thank you.");
    expect(text.b).toContain("pay 900.00 birr on Tahsas 11, 2019. You still owe 900.00 birr");
    expect(text.c).toContain("for 45 days");
    expect(text.e).toContain("pay 900.00 birr tomorrow");
  });
  it("every kind has its words in every language", () => {
    for (const lang of ["am", "om", "en"] as const)
      for (const m of shopMessages(stops, new Map(), today, lang).messages) expect(shopMessageText(m, "Kedir")).toMatch(/900\.00|500\.00/);
  });
});
