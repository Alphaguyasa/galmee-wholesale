/**
 * Who took in the day's money: payments grouped by the member who recorded
 * them (payments.user_id). Counter = paid at the counter for a sale; paid back
 * = a shop repaying its debt. Cash is the part that should be in that person's
 * hand. Pure, so it can be tested without a database.
 */
export type CollectionPayment = {
  userId: string | null;
  amount: number;
  method: string;
  /** 'sales' for money paid with a sale; null with a customer for a repayment. */
  refTable: string | null;
  customerId: string | null;
};

export type StaffCollectionRow = {
  /** null when the payment has no recorder (old rows) */
  userId: string | null;
  /** null when the member is unknown here (removed, or no recorder) */
  name: string | null;
  counter: number;
  repaid: number;
  repaymentCount: number;
  cash: number;
  total: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function collectionsByStaff(payments: CollectionPayment[], names: Map<string, string>): StaffCollectionRow[] {
  const rows = new Map<string, StaffCollectionRow>();
  for (const p of payments) {
    const counter = p.refTable === "sales";
    const repayment = p.refTable === null && p.customerId !== null;
    if (!counter && !repayment) continue; // same split as the daily cash report
    const amount = Number(p.amount);
    if (!Number.isFinite(amount)) continue;
    const key = p.userId ?? "";
    const row = rows.get(key) ?? {
      userId: p.userId,
      name: p.userId ? (names.get(p.userId) ?? null) : null,
      counter: 0,
      repaid: 0,
      repaymentCount: 0,
      cash: 0,
      total: 0,
    };
    if (counter) row.counter += amount;
    else {
      row.repaid += amount;
      row.repaymentCount += 1;
    }
    if (p.method === "cash") row.cash += amount;
    row.total += amount;
    rows.set(key, row);
  }
  return [...rows.values()]
    .map((r) => ({ ...r, counter: round2(r.counter), repaid: round2(r.repaid), cash: round2(r.cash), total: round2(r.total) }))
    .sort((a, b) => b.total - a.total || (a.name ?? "￿").localeCompare(b.name ?? "￿"));
}

/** Start and end of an Addis Ababa (UTC+3, no daylight saving) day as ISO instants. */
export function addisDayBounds(day: string): { from: string; to: string } {
  const from = new Date(`${day}T00:00:00+03:00`);
  const to = new Date(from.getTime() + 24 * 3600 * 1000);
  return { from: from.toISOString(), to: to.toISOString() };
}

export type PageResult<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Reads a query page by page (`fetchPage(from, to)`, both inclusive, as PostgREST `range`)
 * until a short page. Stops with `too_many_rows` past `maxRows`, so a long period never
 * adds up only part of the money.
 */
export async function readAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize: number,
  maxRows: number,
): Promise<PageResult<T>> {
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error || !data) return { data: null, error: error ?? { message: "no_data" } };
    all.push(...data);
    if (all.length > maxRows) return { data: null, error: { message: "too_many_rows" } };
    if (data.length < pageSize) return { data: all, error: null };
  }
}
