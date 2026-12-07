/**
 * ዱቤ trust grade of a shop (A / B / C / N), worked out nightly by the database from this business's own credit
 * book. It informs the person at the counter and never blocks a sale; the credit limit stays the only hard stop.
 * Staff see the letter and one sentence; the owner and managers also see the numbers behind it.
 */
export const GRADES = ["A", "B", "C", "N"] as const;
export type Grade = (typeof GRADES)[number];
export type GradeTone = "ok" | "warn" | "urgent" | "neutral";

export type GradeDTO = {
  grade: Grade;
  cycles: number;
  /** 0..1, or null when no repayment counted yet. */
  onTimeRatio: number | null;
  maxDaysLate: number;
  overdueDays: number;
};

export function parseGrade(value: unknown): Grade | null {
  return typeof value === "string" && (GRADES as readonly string[]).includes(value) ? (value as Grade) : null;
}

export function gradeTone(grade: Grade): GradeTone {
  return grade === "A" ? "ok" : grade === "B" ? "warn" : grade === "C" ? "urgent" : "neutral";
}

/** Who may see the numbers behind a grade (cycles, on-time share, days late). */
export function canSeeGradeNumbers(role: string): boolean {
  return role === "owner" || role === "manager";
}

/** 0.6667 -> 67 (whole per cent), null stays null. */
export function onTimePercent(ratio: number | null): number | null {
  return ratio === null ? null : Math.round(ratio * 100);
}

/** A C-graded shop about to go over its limit: remind that the owner decides (same override path as always). */
export function showOwnerDecidesHint(grade: Grade | null, balance: number, creditLimit: number | null): boolean {
  return grade === "C" && creditLimit !== null && balance >= creditLimit * 0.8;
}

export type GradeCounts = Record<Grade, number>;

export function countGrades(grades: Map<string, Grade>): GradeCounts {
  const counts: GradeCounts = { A: 0, B: 0, C: 0, N: 0 };
  for (const g of grades.values()) counts[g] += 1;
  return counts;
}

/** Keeps the shops with the chosen grade; no grade chosen keeps everybody. */
export function filterByGrade<T extends { id: string }>(rows: T[], grades: Map<string, Grade>, grade: Grade | null): T[] {
  return grade === null ? rows : rows.filter((r) => grades.get(r.id) === grade);
}
