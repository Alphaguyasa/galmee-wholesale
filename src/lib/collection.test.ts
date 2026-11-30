import { describe, expect, it } from "vitest";
import { planRound, stopsToday, type RoundAgeing, type RoundPromise } from "./collection";

function ageing(id: string, total: number, over60 = 0, oldestDays = 10): RoundAgeing {
  return {
    id,
    name: `Shop ${id}`,
    phone: null,
    days0To30: total - over60,
    days31To60: 0,
    daysOver60: over60,
    total,
    oldestDays,
  };
}

function promise(customerId: string, state: RoundPromise["state"], promisedOn: string, owedNow = 500): RoundPromise {
  return {
    id: `p-${customerId}`,
    customerId,
    name: `Shop ${customerId}`,
    phone: "0911000000",
    promisedOn,
    amount: null,
    owedAtPromise: owedNow,
    owedNow,
    state,
    daysLate: state === "broken" ? 2 : 0,
  };
}

describe("planRound", () => {
  it("puts today's promise above an older overdue shop", () => {
    const rows = [ageing("old", 9000, 9000, 120), ageing("today", 400)];
    const stops = planRound(rows, [promise("today", "due_today", "2026-11-30")]);
    expect(stops.map((s) => s.customerId)).toEqual(["today", "old"]);
    expect(stops[0].reason).toBe("due_today");
    expect(stops[1].reason).toBe("overdue");
  });

  it("orders due today, then broken (most owed first), then overdue, then later promises (soonest first)", () => {
    const rows = [
      ageing("a", 8000, 8000),
      ageing("b", 300),
      ageing("c", 700),
      ageing("d", 200),
      ageing("e", 5000),
      ageing("f", 900),
    ];
    const stops = planRound(rows, [
      promise("b", "broken", "2026-11-28", 300),
      promise("c", "broken", "2026-11-27", 700),
      promise("d", "due_today", "2026-11-30", 200),
      promise("e", "waiting", "2026-12-05", 5000),
      promise("f", "waiting", "2026-12-02", 900),
    ]);
    expect(stops.map((s) => `${s.customerId}:${s.reason}`)).toEqual([
      "d:due_today",
      "c:broken",
      "b:broken",
      "a:overdue",
      "f:promised",
      "e:promised",
    ]);
  });

  it("keeps the ageing order among shops without a promise", () => {
    const rows = [ageing("x", 100, 100), ageing("y", 9000), ageing("z", 50, 50)];
    expect(planRound(rows, []).map((s) => s.customerId)).toEqual(["x", "y", "z"]);
  });

  it("ignores kept and replaced promises", () => {
    const rows = [ageing("a", 100), ageing("b", 200)];
    const stops = planRound(rows, [promise("b", "kept", "2026-11-29"), promise("a", "replaced", "2026-11-29")]);
    expect(stops.every((s) => s.reason === "overdue" && s.promise === null)).toBe(true);
  });

  it("adds a promised shop missing from the ageing list, with what it owes now", () => {
    const stops = planRound([ageing("a", 100)], [promise("far", "broken", "2026-11-20", 650)]);
    expect(stops[0]).toMatchObject({ customerId: "far", owed: 650, reason: "broken", ageing: null });
    expect(stops).toHaveLength(2);
  });

  it("drops a promise from a shop outside the list that owes nothing", () => {
    expect(planRound([], [promise("paid", "due_today", "2026-11-30", 0)])).toEqual([]);
  });

  it("lists each shop once", () => {
    const stops = planRound([ageing("a", 100), ageing("a", 100)], [promise("a", "due_today", "2026-11-30")]);
    expect(stops).toHaveLength(1);
  });

  it("counts the stops for today without the later promises", () => {
    const rows = [ageing("a", 100), ageing("b", 200), ageing("c", 300)];
    const stops = planRound(rows, [promise("c", "waiting", "2026-12-03"), promise("b", "due_today", "2026-11-30")]);
    expect(stopsToday(stops)).toBe(2);
  });
});
