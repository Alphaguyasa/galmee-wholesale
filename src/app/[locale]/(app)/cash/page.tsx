import { getTranslations, setRequestLocale } from "next-intl/server";
import { BarChart3, CalendarDays, ChevronLeft, ChevronRight, CreditCard, Download, HandCoins, MessageSquareText, Send, Smartphone, Users, Wallet } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { EthDayField } from "@/components/galmee/eth-day-field";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { MoneySummaryCard } from "@/components/galmee/money-summary-card";
import { LateDay } from "@/components/galmee/late-day";
import { UnsentDay } from "@/components/galmee/unsent-day";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisToday, isIsoDay, shiftIsoDay } from "@/lib/daily-cash";
import { subscriptionStrings } from "@/lib/galmee/billing-payments";
import { drawerCash, moveStrings, moveTotals } from "@/lib/galmee/cash-moves";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listCashMoves } from "@/server/dal/cash-moves";
import { getDailyCash, getStaffCollections } from "@/server/dal/reports";
import { returnTotals, takingsAfterReturns } from "@/lib/sale-return";
import { getReturnsByDay } from "@/server/dal/returns";
import { listCashSales, saleHref } from "@/server/dal/sales";
import { getSession } from "@/server/dal/session";
import { supplierCashPaid } from "@/server/dal/suppliers";

// Cash and Telebirr are always listed (the owner looks for them); the rest only when used that day.
const ALWAYS_SHOWN = new Set(["cash", "telebirr"]);

/** Clock time in Addis Ababa, e.g. 14:05. */
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Addis_Ababa" });

export default async function DailyCashPage({ params, searchParams }: PageProps<"/[locale]/cash">) {
  const [{ locale: rawLocale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;

  const today = addisToday();
  const day = typeof sp.day === "string" && isIsoDay(sp.day) && sp.day <= today ? sp.day : today;
  const [t, te, tr, ti, tt, ts, tsms, tSale, report, session, collected, returns, cashSales, moves, supplierCash] = await Promise.all([
    getTranslations("Cash"),
    getTranslations("Export"),
    getTranslations("Reports"),
    getTranslations("Incoming"),
    getTranslations("Telegram"),
    getTranslations("Staff"),
    getTranslations("Sms"),
    getTranslations("CashSale"),
    getDailyCash(day),
    getSession(),
    getStaffCollections(day),
    getReturnsByDay(day, day),
    listCashSales(day, locale),
    listCashMoves(day, day),
    supplierCashPaid(day, day),
  ]);
  const canExport = session.profile.role === "owner" || session.profile.role === "manager";

  const back = returnTotals(returns);
  // Staff see their own line only; what others gave back is not theirs to hand over.
  const byStaff = takingsAfterReturns(collected, canExport ? returns : returns.filter((r) => r.staffId === session.userId));
  // Staff see only their own moves, so for them the whole drawer cannot be worked out: they get the link alone.
  const s = moveStrings(locale);
  const moved = moveTotals(canExport ? moves : []);
  const cashIn = report.cashIn - back.cashBack;
  const drawer = drawerCash(cashIn, moved);
  const isToday = day === today;
  const credit = report.rows.find((r) => r.method === "credit");
  const methodRows = report.rows.filter(
    (r) => r.method !== "credit" && (ALWAYS_SHOWN.has(r.method) || r.salesCount > 0 || r.salesCollected + r.repayments > 0),
  );
  const nothing = report.salesCount === 0 && report.totalIn === 0 && back.count === 0;
  const dayHref = (d: string) => (d === today ? "/cash" : `/cash?day=${d}`);
  const navLink = cn(buttonVariants({ variant: "outline", size: "lg" }), "shrink-0 px-3");

  return (
    <div className="grid gap-5 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <div className="grid gap-0.5">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="num text-muted-foreground">
          {isToday ? `${t("today")} · ` : null}
          <time dateTime={day}>{formatEthiopianDate(day, locale)}</time>
        </p>
      </div>

      <Link href="/cash/sell" className={cn(buttonVariants({ size: "lg" }), "h-auto min-h-12 justify-self-start whitespace-normal")}>
        <HandCoins className="size-5" aria-hidden />
        {tSale("title")}
      </Link>

      <nav aria-label={t("dayLabel")} className="flex items-end gap-2 md:max-w-md">
        <Link href={dayHref(shiftIsoDay(day, -1))} className={navLink} aria-label={t("previousDay")}>
          <ChevronLeft className="size-5" aria-hidden />
        </Link>
        <p className="money min-w-0 flex-1 self-center text-center font-bold">{formatEthiopianDate(day, locale)}</p>
        {isToday ? (
          <span aria-hidden className={cn(navLink, "pointer-events-none opacity-40")}>
            <ChevronRight className="size-5" />
          </span>
        ) : (
          <Link href={dayHref(shiftIsoDay(day, 1))} className={navLink} aria-label={t("nextDay")}>
            <ChevronRight className="size-5" aria-hidden />
          </Link>
        )}
      </nav>
      {/* Jump to any day, picked in the Ethiopian calendar. */}
      <form action={`/${locale}/cash`} className="grid gap-2 md:max-w-md">
        <EthDayField name="day" label={t("dayLabel")} lang={locale} defaultValue={day} max={today} today={today} />
        <button type="submit" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "justify-self-start")}>
          <CalendarDays className="size-5" aria-hidden />
          {t("show")}
        </button>
      </form>
      <UnsentDay lang={locale} />
      <LateDay lang={locale} day={day} birr={(n) => formatBirr(n, locale)} />

      <MoneySummaryCard
        tone={drawer < 0 ? "warn" : "in"}
        label={moved.cashIn + moved.cashOut > 0 ? s.drawer : t("cashIn")}
        figure={formatBirr(drawer, locale)}
        sub={
          <>
            {moved.cashIn + moved.cashOut > 0 ? <span className="block">{s.drawerHow(formatBirr(cashIn, locale), formatBirr(moved.cashIn, locale), formatBirr(moved.cashOut, locale))}</span> : null}
            {drawer < 0 && moved.count > 0 ? <span className="block font-semibold text-foreground">{s.drawerMinus}</span> : null}
            <span className="block">{`${t("totalIn", { amount: formatBirr(report.totalIn - back.moneyBack, locale) })} · ${t("salesCount", { count: report.salesCount })}`}</span>
          </>
        }
      />
      {supplierCash > 0 ? <p className="num rounded-md border border-warn/40 bg-warn/10 p-3 text-sm md:max-w-md">{t("supplierCash", { amount: formatBirr(supplierCash, locale) })}</p> : null}
      <Link href="/money-out" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 justify-self-start whitespace-normal")}>
        <Wallet className="size-5" aria-hidden />
        {s.link}
      </Link>
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneySummaryCard
          tone="band"
          size="md"
          label={t("repaid")}
          figure={formatBirr(report.repaid, locale)}
          sub={t("repaidSub", { count: report.repaymentCount })}
        />
        <MoneySummaryCard
          tone={report.creditGiven > 0 ? "owed" : "band"}
          size="md"
          label={t("creditGiven")}
          figure={formatBirr(report.creditGiven, locale)}
          sub={t("creditSub", { count: report.creditSales })}
        />
      </div>

      {back.count > 0 ? (
        <p className="num rounded-md border bg-card p-3">
          <span className="font-semibold">{t("broughtBack", { amount: formatBirr(back.returned, locale) })}</span>{" "}
          {t("broughtBackSub", { money: formatBirr(back.moneyBack, locale), debt: formatBirr(back.offDebt, locale) })}
        </p>
      ) : null}

      {nothing ? (
        <EmptyState icon={CalendarDays} message={t("empty")} />
      ) : (
        <section aria-labelledby="by-method" className="grid gap-2">
          <h2 id="by-method" className="font-semibold">
            {t("byMethod")}
          </h2>
          <ListSheet>
            {methodRows.map((row) => (
              <ListRow
                key={row.method}
                title={t(`methods.${row.method}`)}
                className="items-center"
                sub={
                  <span className="num">
                    {t("methodLine", {
                      sales: formatBirr(row.salesCollected, locale),
                      repaid: formatBirr(row.repayments, locale),
                    })}
                  </span>
                }
                right={
                  <span className={cn("num font-bold", row.salesCollected + row.repayments > 0 ? "text-money-in" : "text-muted-foreground")}>
                    {formatBirr(row.salesCollected + row.repayments, locale)}
                  </span>
                }
              />
            ))}
            {credit && credit.salesCount > 0 ? (
              <ListRow
                title={t("methods.credit")}
                className="items-center"
                sub={
                  <>
                    <span className="num">{t("creditSub", { count: credit.salesCount })}</span>
                    <span className="num">{t("creditLine", { total: formatBirr(credit.salesTotal, locale) })}</span>
                  </>
                }
                right={<span className="num font-bold text-owed">{formatBirr(credit.creditGiven, locale)}</span>}
              />
            ) : null}
          </ListSheet>
        </section>
      )}

      {byStaff.length > 0 ? (
        <section aria-labelledby="by-staff" className="grid gap-2">
          <h2 id="by-staff" className="font-semibold">
            {canExport ? t("byStaff") : t("byMe")}
          </h2>
          <ListSheet>
            {byStaff.map((row) => (
              <ListRow
                key={row.userId ?? "none"}
                title={row.name ?? t("staffUnknown")}
                className="items-center"
                sub={
                  <>
                    <span className="num">
                      {t("methodLine", { sales: formatBirr(row.counter, locale), repaid: formatBirr(row.repaid, locale) })}
                    </span>
                    <span className="num">
                      {t("staffLine", { count: row.repaymentCount, cash: formatBirr(row.cash, locale) })}
                    </span>
                    {row.givenBack > 0 ? <span className="num">{t("givenBack", { amount: formatBirr(row.givenBack, locale) })}</span> : null}
                  </>
                }
                right={<span className={cn("num font-bold", row.total < 0 ? "text-owed" : "text-money-in")}>{formatBirr(row.total, locale)}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      {cashSales.length > 0 ? (
        <section aria-labelledby="cash-sales" className="grid gap-2">
          <h2 id="cash-sales" className="num font-semibold">
            {tSale("dayTitle", { count: cashSales.length })}
          </h2>
          <ListSheet>
            {cashSales.map((s) => (
              <ListRow
                key={s.id}
                href={`/${locale}${saleHref(null, s.id)}`}
                prefetch={false}
                title={<span className="line-clamp-2">{s.items.join(", ")}</span>}
                sub={
                  <span className="num">
                    {[clock(s.at), s.method && t.has(`methods.${s.method}`) ? t(`methods.${s.method}`) : null].filter(Boolean).join(" · ")}
                  </span>
                }
                right={<span className="num font-bold">{formatBirr(s.total, locale)}</span>}
              />
            ))}
          </ListSheet>
        </section>
      ) : null}

      <Link href="/reports" className="inline-flex min-h-12 items-center gap-2 justify-self-start text-primary underline underline-offset-4">
        <BarChart3 className="size-4" aria-hidden />
        {tr("link")}
      </Link>

      <Link href="/telegram" className="inline-flex min-h-12 items-center gap-2 justify-self-start text-primary underline underline-offset-4">
        <Send className="size-4" aria-hidden />
        {tt("link")}
      </Link>

      {canExport ? (
        <Link href="/sms" className="inline-flex min-h-12 items-center gap-2 justify-self-start text-primary underline underline-offset-4">
          <MessageSquareText className="size-4" aria-hidden />
          {tsms("link")}
        </Link>
      ) : null}

      {canExport ? (
        <Link href="/incoming" className="inline-flex min-h-12 items-center gap-2 justify-self-start text-primary underline underline-offset-4">
          <Smartphone className="size-4" aria-hidden />
          {ti("link")}
        </Link>
      ) : null}

      {canExport ? (
        <Link href="/staff" className="inline-flex min-h-12 items-center gap-2 justify-self-start text-primary underline underline-offset-4">
          <Users className="size-4" aria-hidden />
          {ts("link")}
        </Link>
      ) : null}

      {canExport ? (
        <Link href="/subscription" className="inline-flex min-h-12 items-center gap-2 justify-self-start text-primary underline underline-offset-4">
          <CreditCard className="size-4" aria-hidden />
          {subscriptionStrings(locale).title}
        </Link>
      ) : null}

      {canExport ? (
        <Link href="/export" className="inline-flex min-h-12 items-center gap-2 justify-self-start text-primary underline underline-offset-4">
          <Download className="size-4" aria-hidden />
          {te("link")}
        </Link>
      ) : null}
    </div>
  );
}
