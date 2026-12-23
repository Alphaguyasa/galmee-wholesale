/** How often one receipt may go to a shop's Telegram (the database holds the same number). */
export const RECEIPT_SEND_LIMIT = 3;

export type ReceiptSendError = "tgNotConnected" | "tgLimit" | "tgNoNumber" | "tgNotFound" | "tgError";

const CODES: [string, ReceiptSendError][] = [
  ["not_connected", "tgNotConnected"],
  ["send_limit", "tgLimit"],
  ["no_receipt_no", "tgNoNumber"],
  // The text did not carry the number: the page printed the short id because no number could be issued.
  ["bad_body", "tgNoNumber"],
  ["not_found", "tgNotFound"],
];

export function receiptSendError(message: string): ReceiptSendError {
  return CODES.find(([code]) => message.includes(code))?.[1] ?? "tgError";
}

/** A Telegram message without its marks, for an SMS. A link has no words of its own there and is left out. */
export function plainText(html: string): string {
  return html
    .replace(/<a [^>]*>[^<]*<\/a>\n?/g, "")
    .replace(/<\/?b>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}
