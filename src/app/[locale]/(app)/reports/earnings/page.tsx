import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { checkRecentAuth, confirmPassword } from "@/actions/reauth";
import { ReauthLink } from "@/components/galmee/reauth-link";
import { buttonVariants } from "@/components/ui/button";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisDay, formatEthMonth, monthPeriod, untilToday } from "@/lib/galmee/eth-calendar";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { monthsBack, MONTHS_BACK } from "@/lib/months-back";
import { getEarnings, type EarningsDTO } from "@/server/dal/earnings";
import { getSession } from "@/server/dal/session";


export default async function EarningsPage({ params, searchParams }: PageProps<"/[locale]/reports/earnings">) {
  const [{ locale: rawLocale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, ti, tw, session] = await Promise.all([getTranslations("Earnings"), getTranslations("Items"), getTranslations("Workbook"), getSession()]);
  if (session.profile.role === "staff") redirect({ href: "/reports", locale });

  const back = monthsBack(sp.back);
  const today = addisDay();
  const period = untilToday(monthPeriod(today, -back), today);
  const month = formatEthMonth(period.ethYear, period.ethMonth, locale);
  const e = await getEarnings(period, locale);
  const step = "inline-flex size-12 items-center justify-center rounded-md border bg-card hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

  return (
    <section className="grid max-w-2xl gap-5 p-4 md:p-0">
      <div className="grid gap-1">
        <Link href="/reports" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
      </div>
      <nav aria-label={t("month")} className="flex items-center gap-2">
        {back < MONTHS_BACK ? (
          <Link href={`/reports/earnings?back=${back + 1}`} prefetch={false} aria-label={t("earlier")} className={step}>
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
        ) : (
          <span className="size-12" />
        )}
        <p className="flex-1 text-center font-bold">{month}</p>
        {back > 0 ? (
          <Link href={back === 1 ? "/reports/earnings" : `/reports/earnings?back=${back - 1}`} prefetch={false} aria-label={t("later")} className={step}>
            <ChevronRight className="size-5" aria-hidden />
          </Link>
        ) : (
          <span className="size-12" />
        )}
      </nav>

      {e === null ? (
        <p role="status">{t("tooMany")}</p>
      ) : e.sold === 0 && e.broughtBack === 0 && e.losses.length === 0 && e.returned === 0 ? (
        <p role="status">{t("none")}</p>
      ) : (
        <>
          <div className="grid gap-0.5">
            <p>{t("earned")}</p>
            <p className={`money text-[2rem] leading-tight font-bold [overflow-wrap:anywhere] ${e.earned < 0 ? "text-owed" : "text-money-in"}`}>
              {formatBirr(e.earned, locale)}
            </p>
            {e.percent !== null ? <p className="money text-sm text-muted-foreground">{t("share", { percent: e.percent })}</p> : null}
          </div>
          <div className="grid gap-2">
            <dl className="divide-y rounded-md border bg-card">
              <Line label={t("sold")} value={formatBirr(e.sold, locale)} />
              {e.broughtBack > 0 ? <Line label={t("broughtBack")} value={formatBirr(e.broughtBack, locale)} /> : null}
              {e.soldUnknownCost > 0 ? <Line label={t("unknownCost")} value={formatBirr(e.soldUnknownCost, locale)} /> : null}
              <Line label={t("cost")} value={formatBirr(e.cost, locale)} />
            </dl>
            <p className="text-sm text-muted-foreground">{t("explain")}</p>
          </div>
          <section className="grid gap-2" aria-labelledby="lost">
            <h2 id="lost" className="text-lg font-bold">
              {t("lostTitle")}
            </h2>
            {e.losses.length === 0 ? (
              <p className="text-muted-foreground">{t("lostNone")}</p>
            ) : (
              <dl className="divide-y rounded-md border bg-card">
                {e.losses.map((l) => (
                  <Line key={l.kind} label={ti(`kinds.${l.kind}`)} value={formatBirr(l.value, locale)} />
                ))}
                {e.losses.length > 1 ? <Line label={t("lostTotal")} value={formatBirr(e.lost, locale)} /> : null}
              </dl>
            )}
            {e.returned > 0 ? <p className="money text-sm text-muted-foreground">{t("returned", { amount: formatBirr(e.returned, locale) })}</p> : null}
          </section>
          <Items id="at-loss" title={t("atLoss")} rows={e.atLoss} locale={locale} sold={(amount) => t("soldFor", { amount })} loss />
          <Items id="best" title={t("best")} rows={e.best} locale={locale} sold={(amount) => t("soldFor", { amount })} />
          {/* Shop names and debts for a whole month, so it asks for the password again like the other downloads. */}
          <ReauthLink
            href={`/api/export/month?back=${back}&lang=${locale}`}
            lang={locale}
            check={checkRecentAuth}
            confirm={confirmPassword}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 gap-2 whitespace-normal md:max-w-md")}
          >
            <Download className="size-5 shrink-0" aria-hidden />
            {tw("download")}
          </ReauthLink>
        </>
      )}
    </section>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 p-3">
      <dt>{label}</dt>
      <dd className="money shrink-0 font-bold">{value}</dd>
    </div>
  );
}

function Items({
  id,
  title,
  rows,
  locale,
  sold,
  loss,
}: {
  id: string;
  title: string;
  rows: EarningsDTO["best"];
  locale: AppLocale;
  sold: (amount: string) => string;
  loss?: boolean;
}) {
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-2" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      <ul className="divide-y rounded-md border bg-card">
        {rows.map((r) => (
          <li key={r.itemId}>
            <Link href={`/items/${r.itemId}`} prefetch={false} className="flex min-h-14 items-start justify-between gap-3 p-3 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
              <span className="grid min-w-0 gap-0.5">
                <span className="font-bold break-words">{r.name}</span>
                <span className="money text-sm text-muted-foreground">{sold(formatBirr(r.sold, locale))}</span>
              </span>
              <span className={`money shrink-0 font-bold ${loss ? "text-owed" : "text-money-in"}`}>{formatBirr(r.earned, locale)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
