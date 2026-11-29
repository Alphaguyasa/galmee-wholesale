import { describe, expect, it } from "vitest";
import { printedReceiptNo, receiptRef } from "./receipt";

describe("receiptRef", () => {
  it("takes the first 8 hex digits in upper case", () => {
    expect(receiptRef("3f2a9c1e-77b0-4d2e-9a10-0c5e8f1b2d3a")).toBe("3F2A9C1E");
  });
  it("is stable for the same id", () => {
    const id = "a1b2c3d4-0000-4000-8000-000000000000";
    expect(receiptRef(id)).toBe(receiptRef(id));
  });
});

describe("printedReceiptNo", () => {
  const id = "3f2a9c1e-77b0-4d2e-9a10-0c5e8f1b2d3a";
  it("uses the issued number of the right series", () => {
    expect(printedReceiptNo("sale", id, "WS-000042")).toBe("WS-000042");
    expect(printedReceiptNo("repayment", id, "WR-000007")).toBe("WR-000007");
    expect(printedReceiptNo("sale", id, "WS-1000000")).toBe("WS-1000000");
  });
  it("falls back to the short id when nothing was issued", () => {
    expect(printedReceiptNo("sale", id, null)).toBe("3F2A9C1E");
    expect(printedReceiptNo("repayment", id, undefined)).toBe("3F2A9C1E");
    expect(printedReceiptNo("sale", id, "")).toBe("3F2A9C1E");
  });
  it("never prints a number from the other series or an odd value", () => {
    expect(printedReceiptNo("sale", id, "WR-000001")).toBe("3F2A9C1E");
    expect(printedReceiptNo("repayment", id, "WS-000001")).toBe("3F2A9C1E");
    expect(printedReceiptNo("sale", id, "WS-12")).toBe("3F2A9C1E");
    expect(printedReceiptNo("sale", id, "<b>WS-000001</b>")).toBe("3F2A9C1E");
  });
});
