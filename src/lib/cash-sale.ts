import { typedNumber } from "@/lib/galmee/typed-number";

/**
 * The price of one unit on this sale: the one agreed with the buyer, else the list price. Only owner and managers may
 * agree on another price (the database refuses it from staff). An empty or unreadable entry is the list price.
 */
export function unitPrice(list: number, agreed: string | undefined, mayAgree: boolean): number {
  if (!mayAgree || !agreed?.trim()) return list;
  const n = typedNumber(agreed);
  return n !== null && n > 0 ? n : list;
}

/** An item was chosen, but its quantity is missing or cannot be read. Left out of the sale it would leave the store unwritten. */
export const hasOpenLine = (lines: readonly { item: string; qty: string }[]): boolean => lines.some((l) => l.item !== "" && !((typedNumber(l.qty, 3) ?? 0) > 0));

/** What was paid at once: nothing when left empty, null when it is no amount. */
export const paidAtOnce = (text: string): number | null => (text.trim() === "" ? 0 : typedNumber(text));

/** The arguments of the core `record_sale` for goods paid in full by a buyer who is not in the book. */
export type CashSale = { clientRef: string; method: string; lines: readonly { item: string; qty: number; price: number }[] };

/**
 * The database adds the lines up exactly, so what is paid must be exact too: quantities may have three decimals and
 * prices two, and plain floating point would leave a sale short by a hair, which it refuses as an unpaid one.
 */
export function cashSaleTotal(lines: CashSale["lines"]): number {
  const units = lines.reduce((sum, l) => sum + Math.round(l.qty * 1000) * Math.round(l.price * 100), 0);
  return units / 100_000;
}

export function cashSaleArgs(sale: CashSale) {
  return {
    p_lines: sale.lines.map((l) => ({ item_id: l.item, qty: l.qty, price: l.price })),
    p_customer: null,
    p_paid: cashSaleTotal(sale.lines),
    p_method: sale.method,
    p_client_ref: sale.clientRef,
    p_due: null,
  };
}
