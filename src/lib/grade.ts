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
