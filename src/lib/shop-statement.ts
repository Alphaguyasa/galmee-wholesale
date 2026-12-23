/** A shop's credit book as a sheet of paper both sides can sign: what stood before, every line, what is owed now. */
export type SheetRow = { id: string; isDebt: boolean; amount: number; at: string; isOpening: boolean; isReturn: boolean };
export type SheetLine = SheetRow & { balance: number };
export type StatementSheet = { before: number; lines: SheetLine[]; taken: number; paid: number; owed: number };

const cents = (n: number) => Math.round(n * 100);

/** Lines from `fromDay` (Addis Ababa) on, oldest first; everything earlier becomes the sum that stood before. All of it without a day. */
export function statementSheet(rows: readonly SheetRow[], fromDay: string | null): StatementSheet {
  const since = fromDay ? Date.parse(`${fromDay}T00:00:00+03:00`) : -Infinity;
  const inOrder = [...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
  let balance = 0;
  let before = 0;
  let taken = 0;
  let paid = 0;
  const lines: SheetLine[] = [];
  for (const r of inOrder) {
    balance += r.isDebt ? cents(r.amount) : -cents(r.amount);
    if (Date.parse(r.at) < since) {
      before = balance;
      continue;
    }
    if (r.isDebt) taken += cents(r.amount);
    else paid += cents(r.amount);
    lines.push({ ...r, balance: balance / 100 });
  }
  return { before: before / 100, lines, taken: taken / 100, paid: paid / 100, owed: balance / 100 };
}

export const SHEET_PERIODS = ["30", "90", "all"] as const;
export type SheetPeriod = (typeof SHEET_PERIODS)[number];
export const sheetPeriod = (raw: unknown): SheetPeriod => SHEET_PERIODS.find((p) => p === raw) ?? "90";
