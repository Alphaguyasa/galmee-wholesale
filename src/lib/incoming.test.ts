import { describe, expect, it } from "vitest";
import { countByState, incomingError, santimToBirr, toIncomingRows, withoutTaken, type QueueRow } from "./incoming";

const row = (over: Partial<QueueRow>): QueueRow => ({
  event_id: "e1",
  channel: "telebirr",
  amount_santim: 125050,
  occurred_at: "2026-11-29T08:00:00Z",
  provider_txn_id: "TX123",
  counterparty_name: "Abebe Shop",
  counterparty_phone: "+251911000000",
  match_state: "exact",
  candidates: 1,
  matched_sale_id: "s1",
  ...over,
});

describe("santimToBirr", () => {
  it("keeps the santim exact", () => {
    expect(santimToBirr(125050)).toBe(1250.5);
    expect(santimToBirr(1)).toBe(0.01);
  });
});

describe("toIncomingRows", () => {
  it("maps a full row", () => {
    const [r] = toIncomingRows([row({})]);
    expect(r).toMatchObject({ eventId: "e1", amount: 1250.5, state: "exact", matchedSaleId: "s1", candidates: 1 });
  });
  it("names a sale only for an exact match", () => {
    const [r] = toIncomingRows([row({ match_state: "contested", matched_sale_id: "s1" })]);
    expect(r.matchedSaleId).toBeNull();
  });
  it("treats an unknown state as nothing found and drops rows it cannot fill", () => {
    const rows = toIncomingRows([row({ match_state: "weird" }), row({ event_id: null }), row({ amount_santim: null })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].state).toBe("no_candidate");
    expect(rows[0].matchedSaleId).toBeNull();
  });
  it("puts exact matches first, newest first inside each group", () => {
    const rows = toIncomingRows([
      row({ event_id: "a", match_state: "ambiguous", occurred_at: "2026-11-29T10:00:00Z" }),
      row({ event_id: "b", match_state: "exact", occurred_at: "2026-11-29T07:00:00Z" }),
      row({ event_id: "c", match_state: "no_candidate", occurred_at: "2026-11-29T11:00:00Z" }),
      row({ event_id: "d", match_state: "exact", occurred_at: "2026-11-29T09:00:00Z" }),
    ]);
    expect(rows.map((r) => r.eventId)).toEqual(["d", "b", "c", "a"]);
    expect(countByState(rows)).toEqual({ exact: 2, review: 2 });
  });
});

describe("withoutTaken", () => {
  it("does not offer a sale that was already paid by another payment", () => {
    const rows = toIncomingRows([row({}), row({ event_id: "e2", matched_sale_id: "s2" })]);
    const left = withoutTaken(rows, new Set(["s1"]));
    expect(left.map((r) => [r.eventId, r.state, r.matchedSaleId])).toEqual([["e1", "no_candidate", null], ["e2", "exact", "s2"]]);
  });
});

describe("incomingError", () => {
  it("says what stopped it", () => {
    expect(["not_exact", "sale_taken", "already_recorded", "owes_less", "not_allowed", "locked", "paused", "x"].map(incomingError)).toEqual([
      "errorNotExact", "errorTaken", "errorRecorded", "errorOwesLess", "errorRole", "errorLocked", "errorLocked", "errorSave",
    ]);
  });
});
