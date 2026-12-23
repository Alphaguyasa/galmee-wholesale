import "server-only";
import type { AppLocale } from "@/i18n/routing";
import { addisDay, dayStartUtc, shiftDay } from "@/lib/galmee/eth-calendar";
import { keptQty } from "@/lib/net-of-returns";
import { readByIds, readPages } from "@/lib/read-pages";
import { quietShops, shopHabits, type HabitItem, type QuietShop, type ShopHabits } from "@/lib/shop-habits";
import { createClient } from "@/lib/supabase/server";

/** How far back a shop's habits are read: about six months. */
export const HABIT_DAYS = 180;
const CAP = 5000;

type Named = HabitItem & { name: string; unit: string };
export type ShopHabitsDTO = Omit<ShopHabits, "items" | "stopped"> & { items: Named[]; stopped: Named[] };

/** What one shop bought in the last six months. RLS keeps it to this business. Null when there is too much to add up. */
export async function getShopHabits(customerId: string, locale: AppLocale): Promise<ShopHabitsDTO | null> {
  const supabase = await createClient();
  const today = addisDay();
  const since = dayStartUtc(shiftDay(today, -HABIT_DAYS));
  const { rows, capped } = await readPages(
    (a, b) => supabase.from("sales").select("id, created_at, sale_lines(item_id, qty, price, wh_sale_return_lines(qty))").eq("customer_id", customerId).gte("created_at", since).order("id").range(a, b),
    CAP,
  );
  if (capped) return null;
  const { items, stopped, ...rest } = shopHabits(
    rows.flatMap((s) => {
      const lines = s.sale_lines.flatMap((l) => (keptQty(l) > 0 ? [{ itemId: l.item_id, qty: keptQty(l), price: Number(l.price) }] : []));
      return lines.length > 0 ? [{ at: s.created_at, lines }] : [];
    }),
    today,
  );
  const found = await readByIds(
    items.map((i) => i.itemId),
    (some, a, b) => supabase.from("items").select("id, name_en, name_am, name_om, unit").in("id", some).order("id").range(a, b),
  );
  const info = new Map(found.map((r) => [r.id, { name: (locale === "am" ? r.name_am : locale === "om" ? r.name_om : null) || r.name_en, unit: r.unit }]));
  const named = (list: HabitItem[]) => list.map((i) => ({ ...i, name: info.get(i.itemId)?.name ?? "?", unit: info.get(i.itemId)?.unit ?? "" }));
  return { ...rest, items: named(items), stopped: named(stopped) };
}

export type LastSaleDTO = { at: string; lines: { itemId: string; qty: number; name: string }[] };

/** The shop's most recent sale, to start the next one from. */
export async function getLastSale(customerId: string, locale: AppLocale): Promise<LastSaleDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sales")
    .select("id, created_at, sale_lines(item_id, qty, wh_sale_return_lines(qty))")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(10);
  if (error) throw new Error("last_sale_failed");
  // The newest one the shop kept something of: a sale that was taken back is not an order to repeat.
  const sale = data.find((s) => s.sale_lines.some((l) => keptQty(l) > 0));
  if (!sale) return null;
  const kept = sale.sale_lines.filter((l) => keptQty(l) > 0);
  const rows = await readByIds(
    [...new Set(kept.map((l) => l.item_id))],
    (some, a, b) => supabase.from("items").select("id, name_en, name_am, name_om").in("id", some).order("id").range(a, b),
  );
  const names = new Map(rows.map((r) => [r.id, (locale === "am" ? r.name_am : locale === "om" ? r.name_om : null) || r.name_en]));
  return { at: sale.created_at, lines: kept.map((l) => ({ itemId: l.item_id, qty: keptQty(l), name: names.get(l.item_id) ?? "?" })) };
}

/** Sales read to find the quiet shops. Past this the list would be wrong, so none is shown. */
const ALL_CAP = 40_000;

export type QuietShopDTO = QuietShop & { name: string; phone: string | null; balance: number };

/** Shops that used to come regularly and have stopped, from the last six months of sales. Null when there is too much to read. */
export async function listQuietShops(): Promise<QuietShopDTO[] | null> {
  const supabase = await createClient();
  const today = addisDay();
  const { rows, capped } = await readPages(
    (a, b) =>
      supabase
        .from("sales")
        .select("id, customer_id, created_at, total, wh_sale_returns(total)")
        .not("customer_id", "is", null)
        .gte("created_at", dayStartUtc(shiftDay(today, -HABIT_DAYS)))
        .order("id")
        .range(a, b),
    ALL_CAP,
  );
  if (capped) return null;
  const quiet = quietShops(
    rows.flatMap((s) => {
      const total = Number(s.total) - s.wh_sale_returns.reduce((sum, r) => sum + Number(r.total), 0);
      return s.customer_id && total > 0 ? [{ customerId: s.customer_id, at: s.created_at, total }] : [];
    }),
    today,
  );
  const shops = await readByIds(
    quiet.map((q) => q.customerId),
    (some, a, b) => supabase.from("customer_balances").select("customer_id, name, phone, balance").in("customer_id", some).order("customer_id").range(a, b),
  );
  const info = new Map(shops.map((s) => [s.customer_id, s]));
  return quiet.flatMap((q) => {
    const s = info.get(q.customerId);
    return s ? [{ ...q, name: s.name ?? "?", phone: s.phone, balance: Number(s.balance ?? 0) }] : [];
  });
}
