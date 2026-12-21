import { describe, expect, it } from "vitest";
import { SHARE_ROWS, statementShareText, type ShareRow } from "./statement-share";

// Made-up shop and figures.
const rows: ShareRow[] = [
  { isDebt: true, amount: 5000, at: "2026-12-01T09:00:00Z", isOpening: true },
  { isDebt: true, amount: 2400, at: "2026-12-10T09:00:00Z", isOpening: false },
  { isDebt: false, amount: 1000, at: "2026-12-15T09:00:00Z", isOpening: false },
];

describe("statementShareText", () => {
  it("English: balance, newest entries first, thanks", () => {
    expect(statementShareText({ lang: "en", business: "Sample Wholesale", shop: "Corner Shop", balance: 6400, rows })).toBe(
      [
        "Sample Wholesale → Corner Shop",
        "Your balance with us: 6,400.00 birr",
        "",
        "Latest entries:",
        "• Tahsas 6, 2019 · Paid 1,000.00 birr",
        "• Tahsas 1, 2019 · Credit 2,400.00 birr",
        "• Hidar 22, 2019 · Opening balance 5,000.00 birr",
        "",
        "Thank you.",
      ].join("\n"),
    );
  });

  it("Amharic and Afaan Oromo use their own words and month names", () => {
    const am = statementShareText({ lang: "am", business: "ናሙና", shop: "ሱቅ", balance: 6400, rows });
    expect(am).toContain("ያለብዎት ዱቤ፦ 6,400.00 ብር");
    expect(am).toContain("ታኅሣሥ");
    expect(am).toContain("ክፍያ 1,000.00 ብር");
    const om = statementShareText({ lang: "om", business: "Fakkeenya", shop: "Suuqii", balance: 6400, rows });
    expect(om).toContain("Liqiin keessan amma: birrii 6,400.00");
    expect(om).toContain("Kaffaltii birrii 1,000.00");
    expect(om).toContain("Liqii duraa birrii 5,000.00");
  });

  it("keeps only the latest entries", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ isDebt: true, amount: i + 1, at: `2026-11-0${i + 1}T08:00:00Z`, isOpening: false }));
    const text = statementShareText({ lang: "en", business: "B", shop: "S", balance: 45, rows: many });
    expect(text.split("\n").filter((l) => l.startsWith("• "))).toHaveLength(SHARE_ROWS);
    expect(text).toContain("Credit 9.00 birr");
    expect(text).not.toContain("Credit 4.00 birr");
  });

  it("says nothing is owed when the balance is settled", () => {
    expect(statementShareText({ lang: "en", business: "B", shop: "S", balance: 0, rows })).toBe("B → S\nYou owe nothing.\nThank you.");
  });
});
