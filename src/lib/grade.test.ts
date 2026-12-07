import { describe, expect, it } from "vitest";
import { canSeeGradeNumbers, countGrades, filterByGrade, gradeTone, onTimePercent, parseGrade, showOwnerDecidesHint, type Grade } from "./grade";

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

describe("grade filter", () => {
  const grades = new Map<string, Grade>([["a", "A"], ["b", "C"], ["c", "C"], ["d", "N"]]);
  const rows = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }];
  it("counts shops per grade", () => {
    expect(countGrades(grades)).toEqual({ A: 1, B: 0, C: 2, N: 1 });
  });
  it("keeps only the chosen grade, or everyone", () => {
    expect(filterByGrade(rows, grades, "C").map((r) => r.id)).toEqual(["b", "c"]);
    expect(filterByGrade(rows, grades, "B")).toEqual([]);
    expect(filterByGrade(rows, grades, null)).toHaveLength(5);
  });
});
