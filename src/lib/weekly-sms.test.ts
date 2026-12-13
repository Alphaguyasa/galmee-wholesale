import { describe, expect, it } from "vitest";
import {
  canSetCustomerSms,
  canSwitchWeeklySms,
  checkTypedCount,
  nextMonday,
  parseSmsLang,
  planWeeklySms,
  smsAmount,
  weeklySmsText,
  type SmsPref,
} from "./weekly-sms";

describe("weekly SMS roles", () => {
  it("only the owner switches the weekly SMS", () => {
    expect(canSwitchWeeklySms("owner")).toBe(true);
    expect(canSwitchWeeklySms("manager")).toBe(false);
    expect(canSwitchWeeklySms("staff")).toBe(false);
  });
  it("owner and manager set a shop's SMS language and opt-out", () => {
    expect(canSetCustomerSms("owner")).toBe(true);
    expect(canSetCustomerSms("manager")).toBe(true);
    expect(canSetCustomerSms("staff")).toBe(false);
  });
});

describe("parseSmsLang", () => {
  it("accepts am, om, en only", () => {
    expect(parseSmsLang("om")).toBe("om");
    expect(parseSmsLang("fr")).toBeNull();
    expect(parseSmsLang(null)).toBeNull();
  });
});

describe("weekly SMS text", () => {
  it("formats amounts like the database", () => {
    expect(smsAmount(1234.5)).toBe("1,234.50");
    expect(smsAmount(100.005)).toBe("100.01");
    expect(smsAmount(1250000)).toBe("1,250,000.00");
  });
  it("writes the same three texts as the database", () => {
    expect(weeklySmsText("am", "Abebe Suq", 1500)).toBe("Abebe Suq፦ ያለብዎት ዱቤ 1,500.00 ብር ነው። እናመሰግናለን።");
    expect(weeklySmsText("om", "Abebe Suq", 1500)).toBe("Abebe Suq: Liqiin keessan amma birrii 1,500.00. Galatoomaa.");
    expect(weeklySmsText("en", "Abebe Suq", 1500)).toBe("Abebe Suq: Your balance with us is 1,500.00 birr. Thank you.");
  });
  it("cuts very long texts at 300 characters", () => {
    expect(Array.from(weeklySmsText("en", "x".repeat(400), 1)).length).toBe(300);
  });
});

describe("planWeeklySms", () => {
  const prefs = new Map<string, SmsPref>([
    ["b", { optedOut: false, lang: "om" }],
    ["c", { optedOut: true, lang: "am" }],
  ]);
  it("counts shops above 100 birr with a phone, by language", () => {
    const plan = planWeeklySms(
      [
        { id: "a", phone: "0911000000", balance: 500 },
        { id: "b", phone: "0911000001", balance: 101 },
        { id: "c", phone: "0911000002", balance: 900 },
        { id: "d", phone: null, balance: 300 },
        { id: "e", phone: "  ", balance: 300 },
        { id: "f", phone: "0911000005", balance: 100 },
        { id: "g", phone: "0911000006", balance: 0 },
      ],
      prefs,
    );
    expect(plan).toEqual({ send: { am: 1, om: 1, en: 0 }, total: 2, noPhone: 2, optedOut: 1 });
  });
  it("is empty when nobody owes", () => {
    expect(planWeeklySms([], prefs).total).toBe(0);
  });
});

describe("nextMonday", () => {
  it("returns the coming Monday, or today when today is Monday", () => {
    expect(nextMonday("2026-12-07")).toBe("2026-12-07"); // Monday
    expect(nextMonday("2026-12-08")).toBe("2026-12-14"); // Tuesday
    expect(nextMonday("2026-12-13")).toBe("2026-12-14"); // Sunday
    expect(nextMonday("2026-12-28")).toBe("2026-12-28");
    expect(nextMonday("2026-12-31")).toBe("2027-01-04");
  });
});

describe("checkTypedCount (typed confirmation before the Monday SMS switches on)", () => {
  it("accepts exactly the number of shops shown, spaces ignored", () => {
    expect(checkTypedCount("25", 25)).toBe("ok");
    expect(checkTypedCount(" 25 ", 25)).toBe("ok");
    expect(checkTypedCount("0", 0)).toBe("ok");
    expect(checkTypedCount("025", 25)).toBe("ok");
  });
  it("refuses an empty or missing answer", () => {
    expect(checkTypedCount("", 25)).toBe("empty");
    expect(checkTypedCount("   ", 25)).toBe("empty");
    expect(checkTypedCount(null, 25)).toBe("empty");
    expect(checkTypedCount(undefined, 0)).toBe("empty");
  });
  it("refuses another number, words and decimals", () => {
    expect(checkTypedCount("24", 25)).toBe("mismatch");
    expect(checkTypedCount("yes", 25)).toBe("mismatch");
    expect(checkTypedCount("25.0", 25)).toBe("mismatch");
    expect(checkTypedCount("2 5", 25)).toBe("mismatch");
    expect(checkTypedCount("1234567", 1234567)).toBe("mismatch");
  });
  it("reads Arabic-Indic and full-width digits from other keyboards", () => {
    expect(checkTypedCount("\u0662\u0665", 25)).toBe("ok");
    expect(checkTypedCount("\uFF12\uFF15", 25)).toBe("ok");
  });
});
