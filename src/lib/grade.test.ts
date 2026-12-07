import { describe, expect, it } from "vitest";
import { canSeeGradeNumbers, gradeTone, onTimePercent, parseGrade, showOwnerDecidesHint } from "./grade";

describe("grade", () => {
  it("parses only A, B, C, N", () => {
    expect(parseGrade("A")).toBe("A");
    expect(parseGrade("N")).toBe("N");
    expect(parseGrade("D")).toBeNull();
    expect(parseGrade(undefined)).toBeNull();
  });
  it("maps grades to status tones", () => {
    expect(gradeTone("A")).toBe("ok");
    expect(gradeTone("B")).toBe("warn");
    expect(gradeTone("C")).toBe("urgent");
    expect(gradeTone("N")).toBe("neutral");
  });
  it("shows the numbers to owner and manager only", () => {
    expect(canSeeGradeNumbers("owner")).toBe(true);
    expect(canSeeGradeNumbers("manager")).toBe(true);
    expect(canSeeGradeNumbers("staff")).toBe(false);
  });
  it("rounds the on-time share to a whole per cent", () => {
    expect(onTimePercent(0.667)).toBe(67);
    expect(onTimePercent(1)).toBe(100);
    expect(onTimePercent(null)).toBeNull();
  });
  it("hints that the owner decides only for C shops near or over their limit", () => {
    expect(showOwnerDecidesHint("C", 900, 1000)).toBe(true);
    expect(showOwnerDecidesHint("C", 500, 1000)).toBe(false);
    expect(showOwnerDecidesHint("B", 1200, 1000)).toBe(false);
    expect(showOwnerDecidesHint("C", 1200, null)).toBe(false);
  });
});
