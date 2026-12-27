import { describe, expect, it } from "vitest";
import { creditSaleSchema, joinNext, receiveStockSchema, stockOutSchema } from "./validation";

const base = {
  customer: "6f1c2d3e-4b5a-4c6d-8e7f-901234567890",
  clientRef: "0a1b2c3d-4e5f-4a6b-8c7d-8e9f0a1b2c3d",
  lines: JSON.stringify([{ item: "11111111-2222-4333-8444-555555555555", qty: 2 }]),
  paid: "",
  method: "cash",
  due: "",
  override: "",
  reason: "",
};

describe("creditSaleSchema", () => {
  it("accepts a sale with nothing paid and no override", () => {
    const r = creditSaleSchema.parse(base);
    expect(r.paid).toBe(0);
    expect(r.override).toBe(false);
    expect(r.due).toBeUndefined();
    expect(r.lines).toEqual([{ item: "11111111-2222-4333-8444-555555555555", qty: 2 }]);
  });

  it("reads the override checkbox and trims the reason", () => {
    const r = creditSaleSchema.parse({ ...base, override: "on", reason: "  pays Friday ", paid: "150", due: "2026-11-20" });
    expect(r).toMatchObject({ override: true, reason: "pays Friday", paid: 150, due: "2026-11-20" });
  });

  it("rejects empty, malformed or zero-quantity lines", () => {
    for (const lines of ["[]", "not json", JSON.stringify([{ item: "x", qty: 1 }]), JSON.stringify([{ item: base.customer, qty: 0 }])]) {
      expect(creditSaleSchema.safeParse({ ...base, lines }).success).toBe(false);
    }
  });

  it("rejects a negative payment and an unknown method", () => {
    expect(creditSaleSchema.safeParse({ ...base, paid: "-5" }).success).toBe(false);
    expect(creditSaleSchema.safeParse({ ...base, method: "chapa" }).success).toBe(false);
  });
});

describe("stockOutSchema", () => {
  const item = "3f2b8c1e-7a4d-4e2b-9c1a-2b3c4d5e6f70";
  const clientRef = base.clientRef;
  it("accepts a positive quantity and a known reason", () => {
    expect(stockOutSchema.safeParse({ item, clientRef, qty: "2.5", reason: "damaged" }).success).toBe(true);
  });
  it("needs a reference, so that a form sent twice counts once", () => {
    expect(stockOutSchema.safeParse({ item, qty: "1", reason: "damaged" }).success).toBe(false);
    expect(receiveStockSchema.safeParse({ item, qty: "1", cost: "5", batch: "" }).success).toBe(false);
    expect(receiveStockSchema.safeParse({ item, clientRef, qty: "1", cost: "5", batch: "" }).success).toBe(true);
  });
  it("refuses zero, negative, over-precise or unknown input", () => {
    expect(stockOutSchema.safeParse({ item, clientRef, qty: "0", reason: "damaged" }).success).toBe(false);
    expect(stockOutSchema.safeParse({ item, clientRef, qty: "-3", reason: "damaged" }).success).toBe(false);
    expect(stockOutSchema.safeParse({ item, clientRef, qty: "1.0001", reason: "damaged" }).success).toBe(false);
    expect(stockOutSchema.safeParse({ item, clientRef, qty: "1", reason: "gift" }).success).toBe(false);
    expect(stockOutSchema.safeParse({ item: "x", clientRef, qty: "1", reason: "count" }).success).toBe(false);
  });
});

describe("joinNext", () => {
  it("keeps an invite link", () => {
    expect(joinNext("/join/K7Q2MX")).toBe("/join/K7Q2MX");
  });
  it("refuses anything else", () => {
    for (const v of [null, undefined, 5, "", "/customers", "/join", "/join/", "/join/k7q2mx", "/join/K7Q2M", "/join/K7Q2MXX", "/join/K7Q2M1", "//evil.example/join/K7Q2MX", "https://evil.example/join/K7Q2MX", "/join/K7Q2MX/../../x", "/join/K7Q2MX?x=1"]) {
      expect(joinNext(v)).toBeNull();
    }
  });
});
