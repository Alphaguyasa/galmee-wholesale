import { getTranslations, setRequestLocale } from "next-intl/server";
import { CashSaleForm } from "@/components/cash-sale-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { packFor } from "@/lib/packs";
import { listItems } from "@/server/dal/items";
import { mayAgree } from "@/server/dal/sales";
import { listPacksByUnit } from "@/server/dal/packs";
import { getSession } from "@/server/dal/session";

/** A sale to a buyer who pays at once and is not in the book. */
export default async function CashSalePage({ params }: PageProps<"/[locale]/cash/sell">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [{ userId, profile }, items, t, ts, tc] = await Promise.all([
    getSession(),
    listItems("", locale),
    getTranslations("CashSale"),
    getTranslations("Sales"),
    getTranslations("Cash"),
  ]);
  const agree = mayAgree(profile.role);
  const packs = await listPacksByUnit(items);
  const inStock = items
    .map((i) => ({ ...i, pack: packFor(packs.get(i.id) ?? []) }))
    .filter((i) => i.onHand > 0 || i.pack)
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .map(({ id, name, unit, price, onHand, cost, pack }) => ({ id, name, unit, price, onHand, pack, ...(agree ? { cost } : {}) }));

  return (
    <section className="grid max-w-md gap-4 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <Link href="/cash" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {tc("title")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      {inStock.length === 0 ? (
        <p className="rounded-md border p-3">
          {ts("noItems")}{" "}
          <Link href="/items" className="text-primary underline underline-offset-4">
            {ts("goToStock")}
          </Link>
        </p>
      ) : (
        <CashSaleForm userId={userId} items={inStock} mayAgree={agree} />
      )}
    </section>
  );
}
