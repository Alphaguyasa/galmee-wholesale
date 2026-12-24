import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PagePrintButton } from "@/components/page-print-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr, formatQty } from "@/lib/money";
import { foldPacks, reorderCost, reorderList } from "@/lib/reorder";
import { listPriceListItems, soldLastTwoWeeks } from "@/server/dal/items";
import { listPackRules } from "@/server/dal/packs";
import { getSession } from "@/server/dal/session";

export default async function ReorderPage({ params }: PageProps<"/[locale]/items/reorder">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;

  const [t, session, { items }, { sold, capped }, packs] = await Promise.all([
    getTranslations("Reorder"),
    getSession(),
    listPriceListItems(locale),
    soldLastTwoWeeks(),
    listPackRules(),
  ]);
  const counted = foldPacks(items, sold, packs);
  const rows = reorderList(counted.items, counted.sold);
  const showCost = session.profile.role !== "staff";
  const cost = reorderCost(rows);

  return (
    <div className="grid gap-4 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <div className="grid gap-1 print:hidden">
        <Link href="/items" className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {rows.length > 0 ? (
        <div className="print:hidden">
          <PagePrintButton label={t("print")} />
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center">{t("empty")}</p>
      ) : (
        <article className="grid gap-3 rounded-lg border bg-card p-4 text-card-foreground print:border-0 print:p-0">
          <header className="grid gap-0.5 border-b pb-2">
            <p className="font-bold">{session.tenant.name}</p>
            <h2 className="text-lg font-bold">{t("title")}</h2>
            <p className="text-xs text-muted-foreground">
              {formatEthiopianDate(new Date(), locale)} · {t("count", { count: rows.length })}
              {showCost && cost > 0 ? ` · ${t("cost", { amount: formatBirr(cost, locale) })}` : ""}
            </p>
          </header>
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.id} className="flex items-end gap-2 py-2 break-inside-avoid">
                <span className="min-w-0 grow">
                  <span className="block font-semibold break-words">{r.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t("line", { onHand: formatQty(r.onHand), sold: formatQty(r.sold14), unit: r.unit })}
                  </span>
                  <span className={r.onHand <= 0 ? "block text-xs font-semibold text-red-700 dark:text-red-300" : "block text-xs font-semibold text-amber-800 dark:text-amber-300"}>
                    {r.onHand <= 0 ? t("out") : r.reason === "low" ? t("low", { level: formatQty(r.reorderLevel) }) : t("fast")}
                  </span>
                </span>
                <span className="grid w-20 shrink-0 justify-items-center gap-0.5">
                  <span className="num text-[11px] leading-none text-muted-foreground">{t("suggest", { qty: formatQty(r.suggest) })}</span>
                  <span aria-hidden className="inline-block h-6 w-20 border-b-2 border-dashed border-foreground/40" />
                </span>
              </li>
            ))}
          </ul>
          {capped ? <p className="text-xs text-muted-foreground">{t("capped")}</p> : null}
        </article>
      )}
    </div>
  );
}
