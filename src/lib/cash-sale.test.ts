import { describe, expect, it } from "vitest";
import { cashSaleArgs, cashSaleTotal, hasOpenLine, paidAtOnce, unitPrice } from "./cash-sale";

describe("a cash sale to a buyer who is not in the book", () => {
  it("is paid to the last santim, however the parts are written", () => {
    expect(cashSaleTotal([{ item: "a", qty: 3, price: 0.1 }, { item: "b", qty: 1, price: 0.2 }])).toBe(0.5);
    expect(cashSaleTotal([{ item: "a", qty: 1.1, price: 2.2 }])).toBe(2.42);
    expect(cashSaleTotal([{ item: "a", qty: 0.333, price: 19.99 }])).toBe(6.65667);
    expect(cashSaleTotal([{ item: "a", qty: 40, price: 6500 }])).toBe(260000);
  });

  it("names nobody and leaves nothing open", () => {
    expect(cashSaleArgs({ clientRef: "r", method: "cash", lines: [{ item: "a", qty: 2, price: 50 }] })).toEqual({
      p_lines: [{ item_id: "a", qty: 2, price: 50 }], p_customer: null, p_paid: 100, p_method: "cash", p_client_ref: "r", p_due: null,
    });
  });
});

describe("the price agreed with the buyer", () => {
  it("counts for owner and managers; anything unreadable is the list price", () => {
    expect([unitPrice(100, "95.5", true), unitPrice(100, "1,250", true), unitPrice(100, "", true), unitPrice(100, undefined, true), unitPrice(100, "abc", true), unitPrice(100, "0", true), unitPrice(100, "95", false)]).toEqual([
      95.5, 1250, 100, 100, 100, 100, 100,
    ]);
  });
});

describe("a sale as it was typed", () => {
  it("adds up to the cent, so that paying all of it is not too much", () => {
    expect(cashSaleTotal([{ item: "a", qty: 3, price: 8.7 }])).toBe(26.1);
    expect(cashSaleTotal([{ item: "a", qty: 7, price: 4.35 }])).toBe(30.45);
  });
  it("notices an item without a quantity that can be read", () => {
    expect(hasOpenLine([{ item: "a", qty: "2" }, { item: "", qty: "" }])).toBe(false);
    for (const qty of ["", "0", "1o", "1,2500"]) expect(hasOpenLine([{ item: "a", qty: "2" }, { item: "b", qty }])).toBe(true);
  });
  it("does not take an unreadable payment for none", () => {
    expect([paidAtOnce(""), paidAtOnce(" "), paidAtOnce("1,250"), paidAtOnce("5oo")]).toEqual([0, 0, 1250, null]);
  });
});
