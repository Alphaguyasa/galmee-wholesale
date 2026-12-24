import "server-only";
import type { AppLocale } from "@/i18n/routing";
import { packError, type PackError, type PackOf } from "@/lib/packs";
import { createClient } from "@/lib/supabase/server";
import { listItems } from "./items";
import { getSession } from "./session";

/**
 * Which item is a pack of which other one (`wh_item_packs`), and the packs opened (`wh_pack_openings`). The tables are newer
 * than the generated types, and a database without them answers with an error: then nothing about packs is shown.
 */
type Answer<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
type RuleRow = { pack_item_id: string; unit_item_id: string; units: number };
type OpeningRow = { id: string; packs: number; units: number; opened_at: string; opened_by: string | null };
type Db = {
  from(table: "wh_item_packs"): { select(columns: string): { order(column: string): { limit(n: number): Answer<RuleRow[]> } } };
  from(table: "wh_pack_openings"): {
    select(columns: string): { eq(column: string, value: string): { is(column: string, value: null): { order(column: string, o: { ascending: boolean }): { limit(n: number): Answer<OpeningRow[]> } } } };
  };
  rpc(fn: "wh_set_pack", args: { p_pack: string; p_unit: string | null; p_units: number | null }): Answer<null>;
  rpc(fn: "wh_open_pack", args: { p_pack: string; p_packs: number; p_client_ref: string }): Answer<number>;
  rpc(fn: "wh_undo_opening", args: { p_opening: string }): Answer<null>;
};
const db = async () => (await createClient()) as unknown as Db;
const CAP = 1000;

async function rules(): Promise<RuleRow[] | null> {
  await getSession();
  const { data, error } = await (await db()).from("wh_item_packs").select("pack_item_id, unit_item_id, units").order("pack_item_id").limit(CAP);
  return error ? null : data;
}

/** The rules alone, for lists that count pieces as part of their carton. */
export async function listPackRules(): Promise<{ pack: string; unit: string; units: number }[]> {
  return ((await rules()) ?? []).map((r) => ({ pack: r.pack_item_id, unit: r.unit_item_id, units: r.units }));
}

/** For the sale screens: the packs each loose item can be taken from. Empty when there are none. */
export async function listPacksByUnit(items: readonly { id: string; name: string; unit: string; onHand: number }[]): Promise<Map<string, PackOf[]>> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out = new Map<string, PackOf[]>();
  for (const r of (await rules()) ?? []) {
    const pack = byId.get(r.pack_item_id);
    if (pack) out.set(r.unit_item_id, [...(out.get(r.unit_item_id) ?? []), { id: pack.id, name: pack.name, unit: pack.unit, units: r.units, onHand: pack.onHand }]);
  }
  return out;
}

export type ItemPacks = {
  /** What one of this item opens into. */
  opensInto: PackOf | null;
  /** The packs this item comes out of. */
  comesFrom: PackOf[];
};

/** Null when this database knows no packs yet. */
export async function getItemPacks(itemId: string, locale: AppLocale): Promise<ItemPacks | null> {
  const all = await rules();
  if (!all) return null;
  const mine = all.filter((r) => r.pack_item_id === itemId || r.unit_item_id === itemId);
  if (mine.length === 0) return { opensInto: null, comesFrom: [] };
  const byId = new Map((await listItems("", locale)).map((i) => [i.id, i]));
  const other = (id: string, units: number): PackOf[] => {
    const i = byId.get(id);
    return i ? [{ id: i.id, name: i.name, unit: i.unit, units, onHand: i.onHand }] : [];
  };
  return {
    opensInto: mine.flatMap((r) => (r.pack_item_id === itemId ? other(r.unit_item_id, r.units) : []))[0] ?? null,
    comesFrom: mine.flatMap((r) => (r.unit_item_id === itemId ? other(r.pack_item_id, r.units) : [])),
  };
}

export type OpeningDTO = { id: string; packs: number; units: number; at: string; mine: boolean };

/** The last packs opened of this item that still stand. */
export async function listOpenings(packId: string): Promise<OpeningDTO[]> {
  const { userId } = await getSession();
  const { data, error } = await (await db())
    .from("wh_pack_openings").select("id, packs, units, opened_at, opened_by").eq("pack_item_id", packId).is("undone_at", null).order("opened_at", { ascending: false }).limit(5);
  if (error || !data) throw new Error("pack_openings_failed");
  return data.map((o) => ({ id: o.id, packs: o.packs, units: o.units, at: o.opened_at, mine: o.opened_by === userId }));
}

type Done = { ok: true } | { ok: false; error: PackError };
const done = (error: { message: string } | null): Done => (error ? { ok: false, error: packError(error.message) } : { ok: true });

/** `unit` null takes the rule away. */
export async function setPack(pack: string, unit: string | null, units: number | null): Promise<Done> {
  return done((await (await db()).rpc("wh_set_pack", { p_pack: pack, p_unit: unit, p_units: units })).error);
}

export async function openPack(pack: string, packs: number, clientRef: string): Promise<Done> {
  return done((await (await db()).rpc("wh_open_pack", { p_pack: pack, p_packs: packs, p_client_ref: clientRef })).error);
}

export async function undoOpening(opening: string): Promise<Done> {
  return done((await (await db()).rpc("wh_undo_opening", { p_opening: opening })).error);
}
