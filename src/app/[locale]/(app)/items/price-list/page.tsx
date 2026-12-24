import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowLeft, FileText } from "lucide-react";
import { PagePrintButton } from "@/components/page-print-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { proformaStrings } from "@/lib/galmee/proforma";
import { formatAmount } from "@/lib/money";
import { hasWholesale, priceListRows } from "@/lib/price-list";
import { cn } from "@/lib/utils";
import { listPriceListItems } from "@/server/dal/items";
import { getSession } from "@/server/dal/session";

export default async function PriceListPage({ params, searchParams }: PageProps<"/[locale]/items/price-list">) {
  const [{ locale: rawLocale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const all = sp.all === "1";

  const [t, session, { items, capped }] = await Promise.all([getTranslations("PriceList"), getSession(), listPriceListItems(locale)]);
  const rows = priceListRows(items, { inStockOnly: !all, locale });
  const wholesale = hasWholesale(rows);
  const tab = (on: boolean) =>
    cn(
      "flex h-11 items-center justify-center rounded px-3 text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
      on ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted",
    );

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
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <nav aria-label={t("whichLabel")} className="grid grow grid-cols-2 gap-1 rounded-md border bg-card p-1 sm:max-w-sm">
          <Link href="/items/price-list" aria-current={!all ? "page" : undefined} className={tab(!all)}>{t("inStock")}</Link>
          <Link href="/items/price-list?all=1" aria-current={all ? "page" : undefined} className={tab(all)}>{t("all")}</Link>
        </nav>
        {rows.length > 0 ? <PagePrintButton label={t("print")} /> : null}
        <Link href="/proforma" prefetch={false} className="inline-flex min-h-12 items-center gap-2 text-primary underline underline-offset-4">
          <FileText className="size-4" aria-hidden />
          {proformaStrings(locale).title}
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center">{t("empty")}</p>
      ) : (
        <article className="grid gap-3 rounded-lg border bg-card p-4 text-card-foreground print:border-0 print:p-0">
          <header className="grid gap-0.5 border-b pb-2">
            <p className="font-bold">{session.tenant.name}</p>
            <h2 className="text-lg font-bold">{t("title")}</h2>
            <p className="text-xs text-muted-foreground">{t("printedOn", { date: formatEthiopianDate(new Date(), locale) })} · {t("currency")}</p>
          </header>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th scope="col" className="py-1 pr-2 font-medium">{t("item")}</th>
                <th scope="col" className="py-1 pr-2 text-right font-medium">{t("price")}</th>
                {wholesale ? <th scope="col" className="py-1 text-right font-medium">{t("wholesale")}</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0 break-inside-avoid">
                  <td className="py-1.5 pr-2 align-top">
                    <span className="block font-semibold break-words">{r.name}</span>
                    <span className="block text-xs text-muted-foreground">{t("per", { unit: r.unit })}</span>
                  </td>
                  <td className="num py-1.5 pr-2 text-right align-top whitespace-nowrap">{r.price > 0 ? formatAmount(r.price) : "–"}</td>
                  {wholesale ? (
                    <td className="num py-1.5 text-right align-top font-semibold whitespace-nowrap">
                      {r.wholesalePrice !== null ? formatAmount(r.wholesalePrice) : "–"}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">{t("footer")}</p>
          {capped ? <p className="text-xs text-muted-foreground">{t("capped")}</p> : null}
        </article>
      )}
    </div>
  );
}
