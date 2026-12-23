"use server";

import { getCustomer } from "@/server/dal/customers";
import { recordCashSale, recordCreditSale, saleHref } from "@/server/dal/sales";
import { getSession, redirectTo } from "@/server/dal/session";
import { cashSaleSchema, creditSaleSchema, formToObject } from "@/server/validation";

export type SaleFormState = { error?: string; canOverride?: boolean } | undefined;

const ERROR_KEYS = {
  over_limit: "errorOverLimit",
  override_not_allowed: "errorOverrideOwner",
  no_stock: "errorNoStock",
  paid_too_much: "errorPaidTooMuch",
  unknown_item: "errorItem",
  locked: "errorLocked",
  failed: "errorSave",
} as const;

export async function giveOnCredit(_prev: SaleFormState, formData: FormData): Promise<SaleFormState> {
  const session = await getSession();
  const parsed = creditSaleSchema.safeParse(
    formToObject(formData, ["customer", "clientRef", "lines", "paid", "method", "due", "override", "reason"]),
  );
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === "lines") return { error: "errorLines" };
    if (field === "paid") return { error: "errorPaid" };
    if (field === "due") return { error: "errorDue" };
    return { error: "errorSave" };
  }

  // Reading through RLS proves the customer belongs to this shop.
  const customer = await getCustomer(parsed.data.customer);
  if (!customer) return { error: "errorSave" };

  const result = await recordCreditSale(parsed.data);
  if (!result.ok) {
    return {
      error: ERROR_KEYS[result.reason],
      canOverride: result.reason === "over_limit" && session.profile.role === "owner",
    };
  }
  return redirectTo(`${saleHref(customer.id, result.saleId)}?new=1`);
}

/** Sells goods to somebody who pays at once and is not in the book. Answers with the sale, so the form can open its receipt. */
export async function sellForCash(input: unknown): Promise<{ saleId: string } | { error: string }> {
  await getSession();
  const parsed = cashSaleSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "lines" ? "errorLines" : "errorSave" };
  const result = await recordCashSale(parsed.data);
  return result.ok ? { saleId: result.saleId } : { error: ERROR_KEYS[result.reason] };
}
