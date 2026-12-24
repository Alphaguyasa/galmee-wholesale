"use server";

import { revalidatePath } from "next/cache";
import { typedNumber } from "@/lib/galmee/typed-number";
import { MAX_UNITS, packReturn, type PackError } from "@/lib/packs";
import { openPack, setPack, undoOpening } from "@/server/dal/packs";
import { getSession, redirectTo } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

export type PackState = { error: PackError } | undefined;

const whole = (v: FormDataEntryValue | null, max: number): number | null => {
  const n = typedNumber(String(v ?? "").trim(), 3);
  return n !== null && Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

/** "1 carton of this is 24 of that" (owner and managers; the database checks it again). */
export async function savePack(_prev: PackState, formData: FormData): Promise<PackState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const [pack, unit] = [uuidParam.safeParse(formData.get("pack")), uuidParam.safeParse(formData.get("unit"))];
  if (!pack.success || !unit.success) return { error: "errorSave" };
  const units = whole(formData.get("units"), MAX_UNITS);
  if (units === null || units < 2) return { error: "errorUnits" };
  const saved = await setPack(pack.data, unit.data, units);
  return saved.ok ? redirectTo(`/items/${pack.data}/pack`) : { error: saved.error };
}

export async function removePack(_prev: PackState, formData: FormData): Promise<PackState> {
  const { profile } = await getSession();
  if (profile.role === "staff") return { error: "errorRole" };
  const pack = uuidParam.safeParse(formData.get("pack"));
  if (!pack.success) return { error: "errorSave" };
  const saved = await setPack(pack.data, null, null);
  return saved.ok ? redirectTo(`/items/${pack.data}`) : { error: saved.error };
}

/** Takes packs off the shelf and puts what is in them there loose; then back to the sale it was needed for. */
export async function openPacks(_prev: PackState, formData: FormData): Promise<PackState> {
  const [pack, ref] = [uuidParam.safeParse(formData.get("pack")), uuidParam.safeParse(formData.get("clientRef"))];
  if (!pack.success || !ref.success) return { error: "errorSave" };
  const packs = whole(formData.get("packs"), 1000);
  if (packs === null) return { error: "errorQty" };
  const opened = await openPack(pack.data, packs, ref.data);
  return opened.ok ? redirectTo(packReturn(formData.get("from"), pack.data)) : { error: opened.error };
}

export async function takeOpeningBack(_prev: PackState, formData: FormData): Promise<PackState> {
  const opening = uuidParam.safeParse(formData.get("opening"));
  if (!opening.success) return { error: "errorSave" };
  const undone = await undoOpening(opening.data);
  if (!undone.ok) return { error: undone.error };
  revalidatePath("/[locale]/items/[id]/pack", "page");
  return undefined;
}
