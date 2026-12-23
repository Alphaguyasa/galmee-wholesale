import { describe, expect, it } from "vitest";
import { sheetPeriod, statementSheet, type SheetRow } from "./shop-statement";

const row = (id: string, isDebt: boolean, amount: number, at: string): SheetRow => ({ id, isDebt, amount, at, isOpening: false, isReturn: false });
const rows = [
  row("d", false, 200.1, "2026-12-20T10:00:00Z"),
  row("a", true, 1000.2, "2026-09-01T08:00:00Z"),
  row("c", true, 500, "2026-12-01T08:00:00Z"),
  row("b", false, 300, "2026-11-30T20:59:00Z"),
];

describe("a shop's statement on paper", () => {
  it("carries what stood before the first day, and adds up to what is owed", () => {
    const s = statementSheet(rows, "2026-12-01");
    expect(s.before).toBe(700.2);
    expect(s.lines.map((l) => [l.id, l.balance])).toEqual([["c", 1200.2], ["d", 1000.1]]);
    expect([s.taken, s.paid, s.owed]).toEqual([500, 200.1, 1000.1]);
    expect(Math.round((s.before + s.taken - s.paid) * 100) / 100).toBe(s.owed);
  });
  it("a line after midnight in Addis Ababa belongs to the new day", () => {
    expect(statementSheet([row("x", true, 5, "2026-11-30T21:00:00Z")], "2026-12-01").lines).toHaveLength(1);
  });
  it("without a day the whole book is on it and nothing stood before", () => {
    const s = statementSheet(rows, null);
    expect([s.before, s.lines.length, s.owed]).toEqual([0, 4, 1000.1]);
    expect(statementSheet([], null)).toEqual({ before: 0, lines: [], taken: 0, paid: 0, owed: 0 });
  });
  it("knows its periods", () => expect([sheetPeriod("30"), sheetPeriod("all"), sheetPeriod("7"), sheetPeriod(["30"])]).toEqual(["30", "all", "90", "90"]));
});
