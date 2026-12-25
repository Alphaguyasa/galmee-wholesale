/** How an incoming payment (seen by a shop phone) fits the open credit sales. */
export type MatchState = "exact" | "ambiguous" | "no_candidate" | "contested";

export type IncomingRow = {
  eventId: string;
  channel: string;
  amount: number;
  occurredAt: string;
  txnId: string | null;
  fromName: string | null;
  fromPhone: string | null;
  state: MatchState;
  candidates: number;
  matchedSaleId: string | null;
};

export type IncomingError = "errorNotExact" | "errorTaken" | "errorRecorded" | "errorOwesLess" | "errorRole" | "errorLocked" | "errorSave";

/** Why a payment was not written on the customer's account, or not taken back. */
export function incomingError(message: string): IncomingError {
  if (/^(not_exact|not_open)/.test(message)) return "errorNotExact";
  if (/^sale_taken/.test(message)) return "errorTaken";
  if (/^already_recorded/.test(message)) return "errorRecorded";
  if (/^owes_less/.test(message)) return "errorOwesLess";
  if (/^not_allowed/.test(message)) return "errorRole";
  if (/^(locked|paused)$/.test(message)) return "errorLocked";
  return "errorSave";
}

export type QueueRow = {
  event_id: string | null;
  channel: string | null;
  amount_santim: number | null;
  occurred_at: string | null;
  provider_txn_id: string | null;
  counterparty_name: string | null;
  counterparty_phone: string | null;
  match_state: string | null;
  candidates: number | null;
  matched_sale_id: string | null;
};

const STATES: readonly MatchState[] = ["exact", "ambiguous", "no_candidate", "contested"];

/** Santim (integer) to birr, without float drift. */
export function santimToBirr(santim: number): number {
  return Math.round(santim) / 100;
}

/** Turns view rows into screen rows; drops rows the view could not fill (never guesses). */
export function toIncomingRows(rows: QueueRow[]): IncomingRow[] {
  const out: IncomingRow[] = [];
  for (const r of rows) {
    if (!r.event_id || !r.occurred_at || r.amount_santim === null || !r.channel) continue;
    const state = STATES.find((s) => s === r.match_state) ?? "no_candidate";
    out.push({
      eventId: r.event_id,
      channel: r.channel,
      amount: santimToBirr(r.amount_santim),
      occurredAt: r.occurred_at,
      txnId: r.provider_txn_id,
      fromName: r.counterparty_name,
      fromPhone: r.counterparty_phone,
      state,
      candidates: r.candidates ?? 0,
      // a sale is named only for an exact match; anything else is for a person to decide
      matchedSaleId: state === "exact" ? r.matched_sale_id : null,
    });
  }
  // exact matches first (quick to check), then the ones that need a look; newest first inside each
  const rank = (s: MatchState) => (s === "exact" ? 0 : 1);
  return out.sort((a, b) => rank(a.state) - rank(b.state) || b.occurredAt.localeCompare(a.occurredAt));
}

/** A sale that already got its payment does not wait for another one, whatever the queue says. */
export function withoutTaken(rows: IncomingRow[], takenSales: ReadonlySet<string>): IncomingRow[] {
  return rows.map((r) => (r.matchedSaleId && takenSales.has(r.matchedSaleId) ? { ...r, state: "no_candidate", candidates: 0, matchedSaleId: null } : r));
}

export function countByState(rows: IncomingRow[]): { exact: number; review: number } {
  const exact = rows.filter((r) => r.state === "exact").length;
  return { exact, review: rows.length - exact };
}
