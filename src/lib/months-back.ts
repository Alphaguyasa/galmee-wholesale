/** How far back the earnings go (Pagume counts as a month). */
export const MONTHS_BACK = 26;

/** The `?back=` of the earnings screen and its Excel file: 0 is this month; anything that is not a number is this month. */
export function monthsBack(value: unknown): number {
  return typeof value === "string" && /^\d{1,2}$/.test(value) ? Math.min(Number(value), MONTHS_BACK) : 0;
}
