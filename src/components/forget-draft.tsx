"use client";

import { useEffect } from "react";
import { clearDraft } from "@/lib/sale-draft";

/** On the receipt of a new sale: the sale is in the books, so this phone stops remembering what was typed. */
export function ForgetDraft({ userId, buyer }: { userId: string; buyer: string }) {
  useEffect(() => clearDraft(userId, buyer), [userId, buyer]);
  return null;
}
