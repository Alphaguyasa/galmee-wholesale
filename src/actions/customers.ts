"use server";

import { MAX_IMPORT_CHARS, planImport } from "@/lib/customer-import";
import { canSetWholesale } from "@/lib/wholesale-price";
import { addCustomer, addCustomers, getCustomer, listCustomerPhones } from "@/server/dal/customers";
import { setWholesaleCustomer } from "@/server/dal/wholesale-prices";
import { getSession, redirectTo } from "@/server/dal/session";
import { customerSchema, formToObject, uuidParam } from "@/server/validation";
import type { FormState } from "./auth";

export async function createCustomer(_prev: FormState, formData: FormData): Promise<FormState> {
  // Any active member of the shop may add a customer (RLS enforces the tenant).
  await getSession();

  const parsed = customerSchema.safeParse(formToObject(formData, ["name", "phone", "creditLimit"]));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    if (field === "phone") return { error: "errorPhone" };
    if (field === "creditLimit") return { error: "errorLimit" };
    return { error: "errorName" };
  }

  const created = await addCustomer(parsed.data);
  if (!created) return { error: "errorSave" };
  return redirectTo(`/customers/${created.id}`);
}

export type ImportState = { error?: string; added?: number; skipped?: number } | undefined;

/** Adds the customers of a CSV file. The file is read again here; nothing from the browser preview is trusted. */
export async function importCustomers(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorRole" };

  const csv = formData.get("csv");
  if (typeof csv !== "string" || csv.trim() === "") return { error: "errorEmpty" };
  if (csv.length > MAX_IMPORT_CHARS) return { error: "errorTooBig" };

  const plan = planImport(csv, await listCustomerPhones());
  if (plan.rows.length === 0) return { error: "errorNothing" };
  const added = await addCustomers(plan.rows);
  if (added === null) return { error: "errorSave" };
  return { added, skipped: plan.problems.length };
}

/** Owner or manager: this customer buys at the wholesale price (on) or back at retail (off). */
export async function setWholesaleBuyer(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (!canSetWholesale(session.profile.role)) return { error: "errorWholesaleRole" };
  const id = uuidParam.safeParse(formData.get("customer"));
  const on = formData.get("on");
  if (!id.success || (on !== "1" && on !== "0")) return { error: "errorWholesaleSave" };
  // Reading through RLS proves the customer belongs to this shop.
  if (!(await getCustomer(id.data))) return { error: "errorWholesaleSave" };
  if (!(await setWholesaleCustomer(id.data, on === "1"))) return { error: "errorWholesaleSave" };
  return redirectTo(`/customers/${id.data}?wholesale=${on}`);
}
