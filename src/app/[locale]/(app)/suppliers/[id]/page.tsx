import { getTranslations, setRequestLocale } from "next-intl/server";
import { HandCoins, PackagePlus, Pencil, Phone } from "lucide-react";
import { supplierOr404 } from "@/components/supplier-screen";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisToday, shiftIsoDay } from "@/lib/daily-cash";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { dueState, SOON_DAYS, supplierBook } from "@/lib/supplier-book";

export default async function SupplierPage({ params }: PageProps<"/[locale]/suppliers/[id]">) {
  const { locale: rawLocale, id } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, tc, s] = await Promise.all([getTranslations("Suppliers"), getTranslations("Cash"), supplierOr404(id)]);
  const today = addisToday();
  const state = dueState(s.balance, s.nextDue, today, shiftIsoDay(today, SOON_DAYS));

  return (
    <section className="grid max-w-2xl gap-5 p-4 md:p-0">
      <Link href="/suppliers" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {t("title")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold break-words">{s.name}</h1>
        <p className="text-sm font-bold">{t(s.balance < 0 ? "aheadNow" : "owedNow")}</p>
        <p className={`money text-[2.25rem] leading-tight font-bold break-words ${s.balance > 0 ? "text-owed" : ""}`}>{formatBirr(Math.abs(s.balance), locale)}</p>
        {state && s.nextDue ? (
          <p className={state === "late" ? "font-bold text-owed" : state === "soon" ? "font-bold text-warn" : undefined}>
            {t(state === "late" ? "late" : "payBy", { date: formatEthiopianDate(s.nextDue, locale) })}
          </p>
        ) : null}
        {s.note ? <p className="text-sm break-words text-muted-foreground">{s.note}</p> : null}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button asChild size="lg" className="h-auto min-h-12 whitespace-normal">
          <Link href={`/suppliers/${s.id}/pay`}>
            <HandCoins aria-hidden />
            {t("payment")}
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="h-auto min-h-12 whitespace-normal">
          <Link href={`/suppliers/${s.id}/bill`}>
            <PackagePlus aria-hidden />
            {t("bill")}
          </Link>
        </Button>
        {s.phone ? (
          <Button asChild size="lg" variant="outline">
            <a href={`tel:${s.phone}`}>
              <Phone aria-hidden />
              {s.phone}
            </a>
          </Button>
        ) : null}
        <Button asChild size="lg" variant="outline">
          <Link href={`/suppliers/${s.id}/edit`}>
            <Pencil aria-hidden />
            {t("edit")}
          </Link>
        </Button>
      </div>
      <section aria-labelledby="book" className="grid gap-2">
        <h2 id="book" className="text-lg font-bold">
          {t("book")}
        </h2>
        {s.entries.length === 0 ? (
          <p>{t("bookEmpty")}</p>
        ) : (
          <ul className="divide-y rounded-md border bg-card">
            {supplierBook(s.entries).map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 p-3">
                <div className={`grid min-w-0 gap-0.5 ${e.after === null ? "text-muted-foreground" : ""}`}>
                  <p className={`font-bold ${e.after === null ? "line-through" : ""}`}>{t(e.kind)}</p>
                  <p className="text-sm text-muted-foreground">
                    {[formatEthiopianDate(e.day, locale), e.method && tc.has(`methods.${e.method}`) ? tc(`methods.${e.method}`) : null].filter(Boolean).join(" · ")}
                  </p>
                  {e.dueDay && e.after !== null ? <p className="text-sm text-muted-foreground">{t("payBy", { date: formatEthiopianDate(e.dueDay, locale) })}</p> : null}
                  {e.note ? <p className="text-sm break-words">{e.note}</p> : null}
                  {e.voidReason ? (
                    <p className="text-sm break-words">{t("struckOut", { reason: e.voidReason })}</p>
                  ) : (
                    <Link
                      href={`/suppliers/${s.id}/entries/${e.id}`}
                      prefetch={false}
                      className="inline-flex min-h-11 w-fit items-center text-sm text-primary underline underline-offset-4"
                    >
                      {t("mistake")}
                      <span className="sr-only"> {formatBirr(e.amount, locale)}</span>
                    </Link>
                  )}
                </div>
                <div className="grid shrink-0 justify-items-end gap-0.5">
                  <span className={`num font-bold ${e.after === null ? "line-through" : e.kind === "bill" ? "text-owed" : "text-paid"}`}>
                    {e.kind === "bill" ? "+" : "−"}
                    {formatBirr(e.amount, locale)}
                  </span>
                  {e.after !== null ? <span className="num text-sm text-muted-foreground">{e.after < 0 ? t("ahead", { amount: formatBirr(-e.after, locale) }) : t("after", { amount: formatBirr(e.after, locale) })}</span> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
