import "server-only";
import type { AppLocale } from "@/i18n/routing";
import { dayStartUtc, shiftDay } from "@/lib/galmee/eth-calendar";
import { buildLoadout, withoutReturned, type Loadout, type LoadoutItem } from "@/lib/loadout";
import { readByIds, readPages } from "@/lib/read-pages";
import { createClient } from "@/lib/supabase/server";
import { listReturnsOfSales } from "./returns";
import { getSession } from "./session";

/** A wholesale day has far fewer sales to shops than this. */
const DAY_SALES_CAP = 2000;

function itemName(item: { name_en: string; name_am: string | null; name_om: string | null }, locale: AppLocale) {
  if (locale === "am") return item.name_am || item.name_en;
  if (locale === "om") return item.name_om || item.name_en;
  return item.name_en;
}

/** The load-out sheet for one Addis Ababa day: that day's sales to shops (row-level security keeps it to this business). */
export async function getLoadout(day: string, locale: AppLocale): Promise<Loadout & { capped: boolean }> {
  await getSession();
  const supabase = await createClient();
  const { rows: data, capped } = await readPages(
    (from, to) =>
      supabase
        .from("sales")
        .select("id, customer_id, total, paid, created_at, customers(name), sale_lines(item_id, qty)")
        .not("customer_id", "is", null)
        .gte("created_at", dayStartUtc(day))
        .lt("created_at", dayStartUtc(shiftDay(day, 1)))
        .order("created_at")
        .order("id")
        .range(from, to),
    DAY_SALES_CAP,
  );

  const ids = [...new Set(data.flatMap((s) => s.sale_lines.map((l) => l.item_id)))];
  const items = new Map<string, LoadoutItem>();
  if (ids.length > 0) {
    const rows = await readByIds(ids, (some, from, to) =>
      supabase.from("items").select("id, name_en, name_am, name_om, unit").in("id", some).order("id").range(from, to),
    );
    for (const r of rows) items.set(r.id, { itemId: r.id, name: itemName(r, locale), unit: r.unit });
  }
  const sales = data.flatMap((s) =>
    s.customer_id
      ? [{
          saleId: s.id,
          customerId: s.customer_id,
          customerName: s.customers?.name ?? "",
          createdAt: s.created_at,
          total: Number(s.total),
          paid: Number(s.paid),
          lines: s.sale_lines.map((l) => ({ itemId: l.item_id, qty: Number(l.qty) })),
        }]
      : [],
  );
  // Goods brought back (or a wrong sale undone) must not go on the truck.
  const left = withoutReturned(sales, await listReturnsOfSales(sales.map((s) => s.saleId)));
  return { ...buildLoadout(left, items), capped };
}
