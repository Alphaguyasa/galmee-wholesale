"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import type { AppLocale } from "@/i18n/routing";
import { MAX_IMPORT_CHARS } from "@/lib/customer-import";
import { planItemImport } from "@/lib/item-import";
import { chunks } from "@/lib/read-pages";
import { addItem, addItems, getItem, listItemNames, receiveStock, stockOut } from "@/server/dal/items";
import { correctBatch, setItemActive, updateItem } from "@/server/dal/item-book";
import { setPrice } from "@/server/dal/shelf";
import { getSession, redirectTo } from "@/server/dal/session";
import { recordSupplierEntry } from "@/server/dal/suppliers";
import { addisToday } from "@/lib/daily-cash";
import { correctBatchSchema, creditDeliverySchema, formToObject, itemSchema, priceChangeSchema, priceChangesSchema, shelfCountSchema, receiveStockSchema, stockOutSchema, uuidParam } from "@/server/validation";
import { canSetWholesale, parseWholesalePrice } from "@/lib/wholesale-price";
import { setItemWholesalePrice } from "@/server/dal/wholesale-prices";
import type { FormState } from "./auth";

export async function addStock(_prev: FormState, formData: FormData): Promise<FormState> {
  // Receiving changes what the shop owns, so only the owner or a manager may do it
  // (the database refuses staff too).
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorReceiveRole" };

  const parsed = receiveStockSchema.safeParse(formToObject(formData, ["item", "qty", "cost", "batch", "clientRef"]));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.path[0] === "cost" ? "errorCost" : "errorQty" };
  }

  // Reading through RLS proves the item belongs to this shop before the batch is written.
  const item = await getItem(parsed.data.item, (await getLocale()) as AppLocale);
  if (!item) return { error: "errorSave" };

  // Goods taken on credit also go into the supplier's book. The choice is checked before anything is written.
  const onCredit = formData.get("supplier") ? creditDeliverySchema.safeParse(formToObject(formData, ["supplier", "clientRef"])) : null;
  if (onCredit && !onCredit.success) return { error: "errorSave" };

  const received = await receiveStock(parsed.data);
  if (!received.ok) return { error: received.reason === "reused" ? "errorReused" : "errorSave" };
  const amount = Math.round(parsed.data.qty * parsed.data.cost * 100) / 100;
  if (onCredit && amount > 0) {
    const { supplier, clientRef } = onCredit.data;
    const note = `${item.name} × ${parsed.data.qty}`.slice(0, 200);
    const bill = await recordSupplierEntry({ supplier, kind: "bill", amount, clientRef, day: addisToday(), due: null, method: null, note });
    // The goods are in; only the debt is missing. Sent back here, the delivery would be written twice.
    if (!bill.ok) return redirectTo(`/suppliers/${supplier}/bill?${new URLSearchParams({ amount: String(amount), note })}`);
  }
  return redirectTo(`/items?received=${item.id}`);
}

export async function removeStock(_prev: FormState, formData: FormData): Promise<FormState> {
  // Taking goods off the books is the owner's or a manager's call (the database refuses staff too).
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorOutRole" };

  const parsed = stockOutSchema.safeParse(formToObject(formData, ["item", "qty", "reason", "clientRef"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "reason" ? "errorOutReason" : "errorQty" };

  const result = await stockOut(parsed.data);
  if (!result.ok) {
    if (result.reason === "no_stock") return { error: "errorOutTooMany" };
    if (result.reason === "not_allowed") return { error: "errorOutRole" };
    if (result.reason === "reused") return { error: "errorReused" };
    return { error: "errorOutSave" };
  }
  return redirectTo(`/items?removed=${parsed.data.item}`);
}

const ITEM_FIELDS = ["nameEn", "nameAm", "nameOm", "unit", "price", "cost", "reorderLevel"] as const;

function itemFieldError(field: PropertyKey | undefined): { error: string } {
  if (field === "unit") return { error: "errorUnit" };
  if (field === "price" || field === "cost" || field === "reorderLevel") return { error: "errorNumber" };
  return { error: "errorItemName" };
}

export async function createItem(_prev: FormState, formData: FormData): Promise<FormState> {
  // Selling prices are the owner's decision: staff can receive goods but not add priced items.
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorRole" };

  const parsed = itemSchema.safeParse(formToObject(formData, ITEM_FIELDS));
  if (!parsed.success) return itemFieldError(parsed.error.issues[0]?.path[0]);

  const created = await addItem(parsed.data);
  if (created === "exists") return { error: "errorItemExists" };
  if (!created) return { error: "errorSave" };
  return redirectTo(`/items/${created.id}/receive`);
}

/** Owner or manager: names, unit, prices and warning level of an item. */
export async function editItem(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorRole" };
  const id = uuidParam.safeParse(formData.get("item"));
  if (!id.success) return { error: "errorEditSave" };
  const parsed = itemSchema.safeParse(formToObject(formData, ITEM_FIELDS));
  if (!parsed.success) return itemFieldError(parsed.error.issues[0]?.path[0]);
  const result = await updateItem({ id: id.data, ...parsed.data });
  if (result === "unit_locked") return { error: "errorUnitLocked" };
  if (result !== "ok") return { error: "errorEditSave" };
  return redirectTo(`/items/${id.data}`);
}

export type ItemActionState = { ok?: true; error?: string } | undefined;

/** Owner or manager: hide an item no longer sold, or show it again. */
export async function setItemVisible(_prev: ItemActionState, formData: FormData): Promise<ItemActionState> {
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorRole" };
  const id = uuidParam.safeParse(formData.get("item"));
  if (!id.success) return { error: "errorEditSave" };
  const result = await setItemActive(id.data, formData.get("active") === "1");
  if (result !== "ok") return { error: result === "has_stock" ? "hideNeedsZero" : "errorEditSave" };
  revalidatePath("/[locale]/items", "layout");
  return { ok: true };
}

/** Owner or manager: one price from the price check. Null when saved, else the message to show. */
export async function changePrice(input: unknown): Promise<string | null> {
  const session = await getSession();
  if (!canSetWholesale(session.profile.role)) return "errorRole";
  const parsed = priceChangeSchema.safeParse(input);
  if (!parsed.success) return "errorPrice";
  const result = await setPrice(parsed.data);
  if (result === "ok") revalidatePath("/[locale]/items", "page");
  return result === "ok" ? null : result === "changed" ? "errorChanged" : "errorSave";
}

/**
 * Saves the differences of a shelf count. Each delivery is checked against the number it was counted from;
 * `saved` says which went in, so the rest can be counted again.
 */
export async function saveShelfCount(
  input: unknown,
): Promise<{ ok: true; saved: string[] } | { ok: false; code: "forbidden" | "changed" | "generic"; saved: string[] }> {
  const session = await getSession();
  if (session.profile.role === "staff") return { ok: false, code: "forbidden", saved: [] };
  const parsed = shelfCountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "generic", saved: [] };
  const saved: string[] = [];
  let changed = false;
  let failed = false;
  // A few at a time: quick on a long count, gentle on the database.
  for (const some of chunks(parsed.data.lines.filter((l) => l.newQty !== l.expectedQty), 5)) {
    const results = await Promise.all(some.map((l) => correctBatch({ item: l.itemId, batch: l.batchId, book: l.expectedQty, found: l.newQty })));
    results.forEach((r, i) => {
      if (r === "ok") saved.push(some[i].batchId);
      else if (r === "changed") changed = true;
      else failed = true;
    });
    if (failed) break;
  }
  revalidatePath("/[locale]/items", "layout");
  return failed ? { ok: false, code: "generic", saved } : changed ? { ok: false, code: "changed", saved } : { ok: true, saved };
}

/** Owner or manager: write what was really counted in one delivery. */
export async function saveCount(_prev: ItemActionState, formData: FormData): Promise<ItemActionState> {
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorOutRole" };
  const parsed = correctBatchSchema.safeParse(formToObject(formData, ["item", "batch", "book", "found"]));
  if (!parsed.success || String(formData.get("found")).trim() === "") return { error: "errorCount" };
  if (parsed.data.book === parsed.data.found) return { error: "errorCountSame" };
  const result = await correctBatch(parsed.data);
  if (result === "failed") return { error: "errorEditSave" };
  revalidatePath("/[locale]/items", "layout");
  return result === "changed" ? { error: "errorCountChanged" } : { ok: true };
}

export type ItemImportState = { error?: string; added?: number; skipped?: number; stockFailed?: number } | undefined;

/** Adds the items of a CSV file. The file is read again here; nothing from the browser preview is trusted. */
export async function importItems(_prev: ItemImportState, formData: FormData): Promise<ItemImportState> {
  const session = await getSession();
  if (session.profile.role === "staff") return { error: "errorRole" };

  const csv = formData.get("csv");
  if (typeof csv !== "string" || csv.trim() === "") return { error: "errorEmpty" };
  if (csv.length > MAX_IMPORT_CHARS) return { error: "errorTooBig" };

  const plan = planItemImport(csv, await listItemNames());
  if (plan.rows.length === 0) return { error: "errorNothing" };
  const result = await addItems(plan.rows);
  if (!result) return { error: "errorSave" };
  return { added: result.added, skipped: plan.problems.length, stockFailed: result.stockFailed };
}

export async function saveWholesalePrice(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();
  if (!canSetWholesale(session.profile.role)) return { error: "errorWholesaleRole" };
  const item = uuidParam.safeParse(formData.get("item"));
  const raw = formData.get("wholesale");
  if (!item.success || typeof raw !== "string") return { error: "errorSave" };
  const parsed = parseWholesalePrice(raw);
  if (!parsed.ok) return { error: "errorWholesalePrice" };

  // Reading through RLS proves the item belongs to this shop before its price is written.
  const found = await getItem(item.data, (await getLocale()) as AppLocale);
  if (!found) return { error: "errorSave" };
  if (!(await setItemWholesalePrice(found.id, parsed.price))) return { error: "errorSave" };
  return redirectTo(`/items?priced=${found.id}`);
}

export type SavePricesResult = { ok: true; outcomes: ("ok" | "changed" | "failed")[] } | { ok: false; error: "errorRole" | "errorPrice" | "errorSave" };

/** Saves several prices, each only if it is still the one the screen showed; says for every one how it went. */
export async function savePrices(input: unknown): Promise<SavePricesResult> {
  const session = await getSession();
  if (!canSetWholesale(session.profile.role)) return { ok: false, error: "errorRole" };
  const parsed = priceChangesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "errorPrice" };
  const outcomes: ("ok" | "changed" | "failed")[] = [];
  for (let at = 0; at < parsed.data.length; at += 10) outcomes.push(...(await Promise.all(parsed.data.slice(at, at + 10).map((c) => setPrice(c)))));
  revalidatePath("/", "layout");
  return { ok: true, outcomes };
}
