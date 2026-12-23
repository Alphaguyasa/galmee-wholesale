import { describe, expect, it } from "vitest";
import { renderTelegramText } from "@/lib/galmee/receipt";
import { plainText, receiptSendError } from "./receipt-telegram";
import { creditSaleReceiptData, repaymentReceiptData } from "./wholesale-receipt";

describe("receiptSendError", () => {
  it("gives each refusal its own message and never the raw database text", () => {
    expect(receiptSendError("not_connected")).toBe("tgNotConnected");
    expect(receiptSendError("send_limit")).toBe("tgLimit");
    expect(receiptSendError("no_receipt_no")).toBe("tgNoNumber");
    expect(receiptSendError("bad_body")).toBe("tgNoNumber");
    expect(receiptSendError("not_found")).toBe("tgNotFound");
    expect(receiptSendError("connection reset by peer")).toBe("tgError");
  });
});

describe("the text the shop gets", () => {
  const common = { tenant: { name: "Abdi & Sons" }, lang: "en" as const, ethDate: "Tahsas 13, 2019 E.C." };
  it("names the receipt number (the database refuses a text without it), the lines and what is owed", () => {
    const text = renderTelegramText(
      creditSaleReceiptData(
        { ref: "WS-000042", createdAt: "2026-12-22T08:00:00Z", total: 1250, paid: 250, method: "cash", customerName: "Lensa <Shop>", lines: [{ name: "Sugar 50 kg", unit: "bag", qty: 1, price: 1250 }], balanceAfter: 3000 },
        common,
      ),
    );
    expect(text).toContain("WS-000042");
    expect(text).toContain("Sugar 50 kg");
    expect(text).toContain("3,000.00");
    expect(text).not.toContain("<Shop>");
    expect(text).toContain("Abdi &amp; Sons");
  });
  it("works for a repayment too", () => {
    const text = renderTelegramText(
      repaymentReceiptData(
        { ref: "WR-000007", createdAt: "2026-12-22T08:00:00Z", amount: 500, method: "telebirr", reference: null, customerName: "Lensa Shop", balanceAfter: 0 },
        { ...common, lineLabel: "Paid back on credit" },
      ),
    );
    expect(text).toContain("WR-000007");
    expect(text).toContain("500.00");
  });
});

describe("plainText", () => {
  it("keeps the words and drops the marks and the link", () => {
    expect(plainText('<b>Receipt</b>\nOil &lt;5 l&gt; &amp; sugar\n<a href="https://x.example/v?a=1&amp;b=2">Check this receipt</a>\n&amp;lt;')).toBe("Receipt\nOil <5 l> & sugar\n&lt;");
  });
});
