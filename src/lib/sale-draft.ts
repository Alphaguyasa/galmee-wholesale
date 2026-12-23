/**
 * A sale being filled in, remembered on this phone: a long load is typed over many minutes, and a call, a tap on
 * another screen or an empty battery used to throw it away. Kept per login and per buyer, for half a day.
 */
export type SaleDraft = {
  lines: { item: string; qty: string; agreed?: string }[];
  method: string;
  clientRef: string;
  /** It was sent and no answer came: it may be in the books already, so it must go again as it is or be checked. */
  sent: boolean;
  /** Only on credit. */
  paid?: string;
  due?: string;
};

export const KEEP_MS = 12 * 60 * 60 * 1000;
const PREFIX = "galmee.sale.";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** `buyer` is the customer's id, or "cash" for a buyer who is not in the book. */
export const draftKey = (userId: string, buyer: string) => `${PREFIX}${userId}.${buyer}`;

function store(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // storage switched off in this browser
  }
}

const isText = (v: unknown): v is string => typeof v === "string";

/** The remembered sale, without items that can no longer be sold; null when there is nothing to carry on with. */
export function readDraft(userId: string, buyer: string, sellable: ReadonlySet<string>, now = Date.now(), from: Store | null = store()): SaleDraft | null {
  try {
    const d = JSON.parse(from?.getItem(draftKey(userId, buyer)) ?? "null") as (SaleDraft & { v: number; at: number }) | null;
    if (!d || d.v !== 1 || !Array.isArray(d.lines) || !isText(d.clientRef) || !isText(d.method) || typeof d.sent !== "boolean") return null;
    // A sale without an answer is never dropped for its age, nor changed.
    if (!d.sent && !(now - d.at <= KEEP_MS)) return null;
    const lines = d.lines.filter((l) => l && isText(l.item) && isText(l.qty) && (l.item !== "" || l.qty !== "") && (d.sent || l.item === "" || sellable.has(l.item)));
    if (lines.length === 0) return null;
    return {
      lines: lines.map(({ item, qty, agreed }) => ({ item, qty, ...(isText(agreed) && agreed !== "" ? { agreed } : {}) })), method: d.method, clientRef: d.clientRef, sent: d.sent,
      ...(isText(d.paid) ? { paid: d.paid } : {}), ...(isText(d.due) ? { due: d.due } : {}),
    };
  } catch {
    return null;
  }
}

export function writeDraft(userId: string, buyer: string, draft: SaleDraft, now = Date.now(), to: Store | null = store()): void {
  try {
    if (draft.lines.every((l) => l.item === "" && l.qty === "")) to?.removeItem(draftKey(userId, buyer));
    else to?.setItem(draftKey(userId, buyer), JSON.stringify({ v: 1, at: now, ...draft }));
  } catch {
    // Storage full: the form works as before, only without memory.
  }
}

export function clearDraft(userId: string, buyer: string, from: Store | null = store()): void {
  try {
    from?.removeItem(draftKey(userId, buyer));
  } catch {
    // nothing was kept
  }
}
