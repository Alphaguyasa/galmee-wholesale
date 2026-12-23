"use server";

import type { SupplierError } from "@/lib/supplier-book";
import { redirectTo } from "@/server/dal/session";
import { addSupplier, editSupplier, mayUseSuppliers, recordSupplierEntry, strikeOutSupplierEntry } from "@/server/dal/suppliers";
import { formToObject, supplierEntrySchema, supplierSchema, uuidParam } from "@/server/validation";

export type SupplierFormState = { error: SupplierError } | undefined;

/** Adds a supplier, or corrects one when the form carries its id. */
export async function saveSupplier(_prev: SupplierFormState, formData: FormData): Promise<SupplierFormState> {
  if (!(await mayUseSuppliers())) return { error: "errorRole" };
  const parsed = supplierSchema.safeParse(formToObject(formData, ["name", "phone", "note"]));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "phone" ? "errorPhone" : field === "name" ? "errorName" : "errorSave" };
  }
  const id = formData.get("supplier");
  if (id !== null && !uuidParam.safeParse(id).success) return { error: "errorSave" };
  const saved = id === null ? await addSupplier(parsed.data) : await editSupplier(String(id), { ...parsed.data, active: formData.get("hidden") !== "on" });
  return saved.ok ? redirectTo(`/suppliers/${saved.id}`) : { error: saved.error };
}

/** Goods taken on credit, or money paid to a supplier. */
export async function saveSupplierEntry(_prev: SupplierFormState, formData: FormData): Promise<SupplierFormState> {
  if (!(await mayUseSuppliers())) return { error: "errorRole" };
  const parsed = supplierEntrySchema.safeParse(formToObject(formData, ["supplier", "kind", "clientRef", "amount", "day", "due", "method", "note"]));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "amount" ? "errorAmount" : field === "day" ? "errorDay" : field === "due" ? "errorDue" : "errorSave" };
  }
  const saved = await recordSupplierEntry(parsed.data);
  return saved.ok ? redirectTo(`/suppliers/${parsed.data.supplier}`) : { error: saved.error };
}

/** A wrong row is struck out with a reason; it stays in the book. */
export async function strikeOutEntry(_prev: SupplierFormState, formData: FormData): Promise<SupplierFormState> {
  if (!(await mayUseSuppliers())) return { error: "errorRole" };
  const [supplier, entry] = [uuidParam.safeParse(formData.get("supplier")), uuidParam.safeParse(formData.get("entry"))];
  if (!supplier.success || !entry.success) return { error: "errorSave" };
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  if (reason.length < 3) return { error: "errorReason" };
  const saved = await strikeOutSupplierEntry(entry.data, reason);
  return saved.ok ? redirectTo(`/suppliers/${supplier.data}`) : { error: saved.error };
}
