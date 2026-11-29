/** Short printable reference for a record id: the first 8 hex digits, upper case. */
export function receiptRef(id: string): string {
  return id.replaceAll("-", "").slice(0, 8).toUpperCase();
}

export type ReceiptKind = "sale" | "repayment";

const ISSUED = { sale: /^WS-\d{6,}$/, repayment: /^WR-\d{6,}$/ } as const;

/**
 * The number printed on a receipt: the business's own gapless number (WS-000001 for a
 * credit sale, WR-000001 for a repayment) when the database issued one, otherwise the
 * short id, so a receipt can always be shown and reprinted.
 */
export function printedReceiptNo(kind: ReceiptKind, id: string, issued: string | null | undefined): string {
  return typeof issued === "string" && ISSUED[kind].test(issued) ? issued : receiptRef(id);
}
