import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CalendarHeart } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PagePrintButton } from "@/components/page-print-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisDay, dayStartUtc, formatEthDay, formatEthRange, isoToJdn, shiftDay } from "@/lib/galmee/eth-calendar";
import { nextHolidayToPlan } from "@/lib/galmee/holiday-checklist";
import { HOLIDAY_NAMES } from "@/lib/galmee/holidays";
import { holidayCost, holidayList, PLAN_DAYS, type HolidayRow } from "@/lib/holiday-list";
import { formatBirr, formatQty } from "@/lib/money";
import { listPriceListItems, soldBetween } from "@/server/dal/items";
import { getSession } from "@/server/dal/session";

/** The next feast: what sold around it last year, less what is in the store now, as a list to take to the supplier. Owner and managers. */
export default async function HolidayStockPage({ params }: PageProps<"/[locale]/items/holiday">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [{ profile, tenant }, t, ti, tr] = await Promise.all([getSession(), getTranslations("HolidayStock"), getTranslations("Items"), getTranslations("Reorder")]);
  if (profile.role === "staff") redirect(`/${locale}/items`);
  const today = addisDay();
  const plan = nextHolidayToPlan(today, PLAN_DAYS);
  const back = (
    <Link href="/items" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4 print:hidden">
      {ti("back")}
    </Link>
  );
  if (!plan)
    return (
      <div className="grid gap-4 px-4 pt-4 md:px-0 md:pt-0">
        {back}
        <EmptyState icon={CalendarHeart} message={t("nothing")} />
      </div>
    );

  const { holiday, window } = plan;
  const name = HOLIDAY_NAMES[holiday.code][locale];
  const [{ items }, { sold, capped }] = await Promise.all([listPriceListItems(locale), soldBetween(dayStartUtc(window.fromDay), dayStartUtc(shiftDay(window.toDay, 1)))]);
  const rows = holidayList(items, sold);
  const { total, withoutCost } = holidayCost(rows);
  const groups: { title: string; rows: HolidayRow[] }[] = [
    { title: t("short"), rows: rows.filter((r) => r.missing > 0) },
    { title: t("enough"), rows: rows.filter((r) => r.missing === 0) },
  ].filter((g) => g.rows.length > 0);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-4 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <div className="grid gap-1">
        {back}
        <p className="hidden font-bold print:block">{tenant.name}</p>
        <h1 className="text-[1.375rem] font-bold">{t("title", { holiday: name })}</h1>
        <p className="font-semibold">{t("when", { date: formatEthDay(holiday.day, locale), days: isoToJdn(holiday.day) - isoToJdn(today) })}</p>
        {holiday.expected ? <p className="text-sm text-muted-foreground">{t("moon")}</p> : null}
        <p className="text-muted-foreground">{rows.length > 0 ? t("intro", { holiday: name, range: formatEthRange(window.fromDay, window.toDay, locale) }) : t("none", { holiday: name })}</p>
      </div>
      {groups.map((g) => (
        <section key={g.title} className="grid gap-2" aria-label={g.title}>
          <h2 className="text-lg font-bold">{g.title}</h2>
          <ul className="divide-y rounded-md border bg-card">
            {g.rows.map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-3 p-3 break-inside-avoid">
                <span className="grid min-w-0">
                  <span className="font-semibold break-words">{r.name}</span>
                  <span className="text-sm text-muted-foreground">{t("sold", { sold: formatQty(r.sold), onHand: formatQty(r.onHand), unit: r.unit })}</span>
                </span>
                {r.missing > 0 ? <span className="num shrink-0 font-bold">{t("buy", { qty: formatQty(r.missing), unit: r.unit })}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {total > 0 ? <p className="font-semibold">{t("cost", { amount: formatBirr(total, locale) })}</p> : null}
      {withoutCost > 0 ? <p className="text-sm text-muted-foreground">{t("withoutCost", { count: withoutCost })}</p> : null}
      {capped ? <p className="text-sm text-muted-foreground">{t("capped")}</p> : null}
      {rows.length > 0 ? (
        <div className="print:hidden">
          <PagePrintButton label={tr("print")} />
        </div>
      ) : null}
    </div>
  );
}
