import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PagePrintButton } from "@/components/page-print-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisToday, shiftIsoDay } from "@/lib/daily-cash";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { countsForCustomer } from "@/lib/galmee/repayment-void";
import { formatBirr } from "@/lib/money";
import { SHEET_PERIODS, sheetPeriod, statementSheet } from "@/lib/shop-statement";
import { cn } from "@/lib/utils";
import { smsAmount } from "@/lib/weekly-sms";
import { getCustomer, getStatement } from "@/server/dal/customers";
import { getStatementMarks } from "@/server/dal/repayment-voids";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** The shop's credit book on paper, to go through together and sign: a mistake that was taken back is left out, it changes nothing. */
export default async function ShopStatementPage({ params, searchParams }: PageProps<"/[locale]/customers/[id]/statement">) {
  const [{ locale: rawLocale, id }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success) notFound();
  const [customer, rows, marks, { tenant }, t, tc, tr] = await Promise.all([
    getCustomer(id),
    getStatement(id),
    getStatementMarks(id),
    getSession(),
    getTranslations("Statement"),
    getTranslations("Customers"),
    getTranslations("Reorder"),
  ]);
  if (!customer) notFound();
  const period = sheetPeriod(sp.days);
  const today = addisToday();
  const from = period === "all" ? null : shiftIsoDay(today, -Number(period));
  const sheet = statementSheet(rows.filter((r) => countsForCustomer(marks.get(r.id))), from);
  const cell = "num py-1.5 text-end align-top whitespace-nowrap";

  return (
    <div className="grid max-w-3xl grid-cols-1 gap-4 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <div className="grid gap-3 print:hidden">
        <Link href={`/customers/${id}`} className="inline-flex min-h-12 w-fit items-center break-words text-primary underline underline-offset-4">
          {customer.name}
        </Link>
        <nav aria-label={t("period")} className="flex flex-wrap gap-2">
          {SHEET_PERIODS.map((p) => (
            <Link
              key={p}
              href={`/customers/${id}/statement?days=${p}`}
              replace
              prefetch={false}
              aria-current={p === period ? "page" : undefined}
              className={cn("inline-flex min-h-12 items-center rounded-md border px-3 text-sm font-semibold", p === period ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card")}
            >
              {p === "all" ? t("all") : t("lastDays", { days: Number(p) })}
            </Link>
          ))}
        </nav>
        <PagePrintButton label={tr("print")} />
      </div>

      <article className="grid grid-cols-1 gap-3 rounded-lg border bg-card p-3 text-card-foreground md:p-6 print:border-0 print:p-0">
        <header className="grid gap-0.5 border-b pb-2">
          <p className="font-bold break-words">{tenant.name}</p>
          <h1 className="text-lg font-bold break-words">{t("title", { shop: customer.name })}</h1>
          <p className="text-sm">
            {from ? t("range", { from: formatEthiopianDate(from, locale), to: formatEthiopianDate(today, locale) }) : t("upTo", { to: formatEthiopianDate(today, locale) })}
          </p>
        </header>
        <div role="region" aria-label={t("title", { shop: customer.name })} tabIndex={0} className="overflow-x-auto print:overflow-visible">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="border-b text-start">
              <th scope="col" className="py-1.5 pe-1 text-start font-semibold">{t("day")}</th>
              <th scope="col" className="px-1 py-1.5 text-end font-semibold">{t("taken")}</th>
              <th scope="col" className="px-1 py-1.5 text-end font-semibold">{t("paid")}</th>
              <th scope="col" className="py-1.5 text-end font-semibold">{t("left")}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {from ? (
              <tr>
                <th scope="row" colSpan={3} className="py-1.5 text-start font-semibold">{t("before")}</th>
                <td className={cn(cell, "font-semibold")}>{smsAmount(sheet.before)}</td>
              </tr>
            ) : null}
            {sheet.lines.map((l) => (
              <tr key={l.id} className="break-inside-avoid">
                <th scope="row" className="py-1.5 pe-1 text-start font-normal">
                  {formatEthiopianDate(l.at, locale, { era: false })}
                  <span className="block text-muted-foreground">{l.isOpening ? tc("openingBalance") : l.isReturn ? tc("broughtBack") : l.isDebt ? tc("debt") : tc("repayment")}</span>
                </th>
                <td className={cn(cell, "px-1")}>{l.isDebt ? smsAmount(l.amount) : ""}</td>
                <td className={cn(cell, "px-1")}>{l.isDebt ? "" : smsAmount(l.amount)}</td>
                <td className={cell}>{smsAmount(l.balance)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t font-bold">
              <th scope="row" className="py-2 pe-1 text-start">{t("total")}</th>
              <td className={cn(cell, "px-1")}>{smsAmount(sheet.taken)}</td>
              <td className={cn(cell, "px-1")}>{smsAmount(sheet.paid)}</td>
              <td className={cell}>{smsAmount(sheet.owed)}</td>
            </tr>
          </tfoot>
        </table>
        </div>
        {sheet.lines.length === 0 ? <p>{t("nothing")}</p> : null}
        <p className="text-lg font-bold">{sheet.owed < 0 ? t("ahead", { amount: formatBirr(-sheet.owed, locale) }) : t("owed", { amount: formatBirr(sheet.owed, locale) })}</p>
        <div className="mt-6 grid grid-cols-2 gap-6 text-sm break-inside-avoid">
          <p className="border-t border-foreground pt-1 break-words">{t("signShop", { shop: customer.name })}</p>
          <p className="border-t border-foreground pt-1 break-words">{t("signUs", { business: tenant.name })}</p>
        </div>
      </article>
    </div>
  );
}
