import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Plus, Truck } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisToday, shiftIsoDay } from "@/lib/daily-cash";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { dueState, SOON_DAYS, supplierTotals } from "@/lib/supplier-book";
import { listSuppliers } from "@/server/dal/suppliers";

/** What the business owes to its suppliers (owner and managers). */
export default async function SuppliersPage({ params }: PageProps<"/[locale]/suppliers">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, ti, all] = await Promise.all([getTranslations("Suppliers"), getTranslations("Items"), listSuppliers()]);
  if (!all) notFound();
  const today = addisToday();
  const soon = shiftIsoDay(today, SOON_DAYS);
  // A hidden supplier shows again as long as money is open between the two.
  const list = all.filter((s) => s.active || s.balance !== 0);
  const totals = supplierTotals(all);

  return (
    <section className="grid max-w-2xl gap-5 p-4 md:p-0">
      <Link href="/items" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {ti("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="money text-[2.25rem] leading-tight font-bold break-words">{formatBirr(totals.owed, locale)}</p>
        <p className="text-muted-foreground">{t("owedTo", { count: totals.owedTo })}</p>
        {totals.ahead > 0 ? <p className="text-sm">{t("aheadTotal", { amount: formatBirr(totals.ahead, locale) })}</p> : null}
      </div>
      <Button asChild size="lg" className="h-auto min-h-12 justify-self-start whitespace-normal">
        <Link href="/suppliers/new">
          <Plus aria-hidden />
          {t("add")}
        </Link>
      </Button>
      {list.length === 0 ? (
        <EmptyState icon={Truck} message={t("emptyHint")} />
      ) : (
        <ListSheet>
          {list.map((s) => {
            const state = dueState(s.balance, s.nextDue, today, soon);
            return (
              <ListRow
                key={s.id}
                href={`/${locale}/suppliers/${s.id}`}
                prefetch={false}
                title={s.name}
                sub={
                  state && s.nextDue ? (
                    <span className={state === "late" ? "font-bold text-owed" : state === "soon" ? "font-bold text-warn" : undefined}>
                      {t(state === "late" ? "late" : "payBy", { date: formatEthiopianDate(s.nextDue, locale) })}
                    </span>
                  ) : s.balance > 0 && s.openSince ? (
                    t("since", { date: formatEthiopianDate(s.openSince, locale) })
                  ) : (
                    (s.phone ?? undefined)
                  )
                }
                right={
                  <span className={`num font-bold ${s.balance > 0 ? "text-owed" : ""}`}>
                    {s.balance < 0 ? t("ahead", { amount: formatBirr(-s.balance, locale) }) : formatBirr(s.balance, locale)}
                  </span>
                }
              />
            );
          })}
        </ListSheet>
      )}
    </section>
  );
}
