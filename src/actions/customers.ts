"use server";

import { MAX_IMPORT_CHARS, planImport } from "@/lib/customer-import";
import { canEditCustomer } from "@/lib/customer-edit";
import { canSetWholesale } from "@/lib/wholesale-price";
import { addCustomer, addCustomers, getCustomer, listKnownCustomers, updateCustomer, type CustomerSaveResult } from "@/server/dal/customers";
import { setWholesaleCustomer } from "@/server/dal/wholesale-prices";
import { getSession, redirectTo } from "@/server/dal/session";
import { customerSchema, formToObject, uuidParam } from "@/server/validation";
import type { FormState } from "./auth";

export type CustomerFormState =
  | {
      error: string;
      /** Who already has the phone or the name, for a link to that customer. */
      other?: { id: string; name: string };
    }
  | undefined;

function readCustomer(formData: FormData) {
  const parsed = customerSchema.safeParse(formToObject(formData, ["name", "phone", "creditLimit", "notes"]));
  if (parsed.success) return { ok: true, data: parsed.data } as const;
  const field = parsed.error.issues[0]?.path[0];
  const error = field === "phone" ? "errorPhone" : field === "creditLimit" ? "errorLimit" : field === "notes" ? "errorNotes" : "errorName";
  return { ok: false, error } as const;
}

function refused(r: Exclude<CustomerSaveResult, { ok: true }>): CustomerFormState {
  if (r.reason === "phone_taken") return { error: "errorPhoneTaken", other: r.other };
  if (r.reason === "same_name") return { error: "errorSameName", other: r.other };
  return { error: r.reason === "locked" ? "errorLocked" : "errorSave" };
}

export async function createCustomer(_prev: CustomerFormState, formData: FormData): Promise<CustomerFormState> {
  // Any active member of the shop may add a customer (RLS enforces the tenant).
  await getSession();
  const read = readCustomer(formData);
  if (!read.ok) return { error: read.error };
  const created = await addCustomer(read.data);
  if (!created.ok) return refused(created);
  return redirectTo(`/customers/${created.id}`);
}

/** Owner or manager: the name, phone, credit limit and note of a customer. */
export async function editCustomer(_prev: CustomerFormState, formData: FormData): Promise<CustomerFormState> {
  const session = await getSession();
  if (!canEditCustomer(session.profile.role)) return { error: "errorEditRole" };
  const id = uuidParam.safeParse(formData.get("customer"));
  if (!id.success) return { error: "errorSave" };
  const read = readCustomer(formData);
  if (!read.ok) return { error: read.error };
  const saved = await updateCustomer(id.data, read.data);
  if (!saved.ok) return refused(saved);
  return redirectTo(`/customers/${id.data}`);
}

export type ImportState = { error?: string; added?: number; skipped?: number } | undefined;

/** Adds the customers of a CSV file. The file is read again here; nothing from the browser preview is trusted. */
export async function importCustomers(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorRole" };

  const csv = formData.get("csv");
  if (typeof csv !== "string" || csv.trim() === "") return { error: "errorEmpty" };
  if (csv.length > MAX_IMPORT_CHARS) return { error: "errorTooBig" };

  const known = await listKnownCustomers();
  const plan = planImport(csv, known.phones, known.namesWithoutPhone);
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
