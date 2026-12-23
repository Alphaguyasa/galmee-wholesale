import { getTranslations, setRequestLocale } from "next-intl/server";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { sharePercent } from "@/lib/business-worth";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr, formatQty } from "@/lib/money";
import { getSession } from "@/server/dal/session";
import { supplierTotals } from "@/lib/supplier-book";
import { listSuppliers } from "@/server/dal/suppliers";
import { getWorth } from "@/server/dal/worth";

/** Where the owner's money is today: in the store and with the shops. */
export default async function WorthPage({ params }: PageProps<"/[locale]/reports/worth">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, te, session] = await Promise.all([getTranslations("Worth"), getTranslations("Earnings"), getSession()]);
  if (session.profile.role === "staff") return redirect({ href: "/reports", locale });
  const [w, suppliers] = await Promise.all([getWorth(locale), listSuppliers()]);
  const youOwe = suppliers ? supplierTotals(suppliers).owed : 0;
  const stockShare = w ? sharePercent(w.stock, w.total) : 0;

  return (
    <section className="grid max-w-2xl gap-5 p-4 md:p-0">
      <Link href="/reports" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {te("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="num text-muted-foreground">{formatEthiopianDate(addisDay(), locale)}</p>
      </div>
      {!w ? (
        <p role="status">{t("tooMany")}</p>
      ) : (
        <>
          <div className="grid gap-1">
            <p className="font-bold">{t("total")}</p>
            <p className="money text-[2.25rem] leading-tight font-bold break-words">{formatBirr(w.total, locale)}</p>
            <p className="text-sm text-muted-foreground">{t("explain")}</p>
          </div>
          {w.total > 0 ? (
            // An SVG, not a width style: the security policy refuses style attributes.
            <svg viewBox="0 0 100 4" preserveAspectRatio="none" className="h-4 w-full rounded-sm" aria-hidden>
              <rect width="100" height="4" className={w.owed > 0 ? "fill-owed" : "fill-primary"} />
              {w.owed > 0 && w.stock > 0 ? (
                <>
                  <rect width={stockShare} height="4" className="fill-primary" />
                  <rect x={stockShare} width="0.7" height="4" className="fill-background" />
                </>
              ) : null}
            </svg>
          ) : null}
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="grid content-start gap-1 rounded-md border border-l-4 border-l-primary bg-card p-3">
              <dt>{t("stock", { count: w.items })}</dt>
              <dd className="money text-2xl font-bold break-words">{formatBirr(w.stock, locale)}</dd>
              <dd className="text-sm text-muted-foreground">{t("share", { percent: stockShare })}</dd>
              <dd className="text-sm">{t("sells", { amount: formatBirr(w.stockSells, locale) })}</dd>
            </div>
            <div className="grid content-start gap-1 rounded-md border border-l-4 border-l-owed bg-card p-3">
              <dt>{t("owed", { count: w.debtors })}</dt>
              <dd className="money text-2xl font-bold break-words text-owed">{formatBirr(w.owed, locale)}</dd>
              <dd className="text-sm text-muted-foreground">{t("share", { percent: w.total > 0 && w.owed > 0 ? 100 - stockShare : 0 })}</dd>
              <dd>
                <Link href="/overdue" className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4">
                  {t("toOverdue")}
                </Link>
              </dd>
            </div>
          </dl>
          {youOwe > 0 ? (
            <div className="grid gap-1 rounded-md border bg-card p-3">
              <Link href="/suppliers" className="inline-flex min-h-11 w-fit items-center text-primary underline underline-offset-4">
                {t("youOwe", { amount: formatBirr(youOwe, locale) })}
              </Link>
              <p className="font-bold">{t("left", { amount: formatBirr(Math.round((w.total - youOwe) * 100) / 100, locale) })}</p>
            </div>
          ) : null}
          {w.expired > 0 ? (
            <p role="note" className="rounded-md border border-warn p-3 text-sm">
              {t("expired", { amount: formatBirr(w.expired, locale) })}
            </p>
          ) : null}
          {w.unknown.items > 0 ? (
            <p role="note" className="rounded-md border p-3 text-sm">
              {t("unknown", { count: w.unknown.items, amount: formatBirr(w.unknown.sells, locale) })}
            </p>
          ) : null}
          {w.rows.length > 0 ? (
            <section aria-labelledby="most" className="grid gap-2">
              <h2 id="most" className="text-lg font-bold">
                {t("most")}
              </h2>
              <ListSheet>
                {w.rows.map((r) => (
                  <ListRow
                    key={r.id}
                    href={`/${locale}/items/${r.id}`}
                    prefetch={false}
                    title={r.name}
                    sub={
                      <span className="num">
                        {formatQty(r.qty)} {r.unit}
                      </span>
                    }
                    right={<span className="num font-bold">{r.cost === null ? t("noCost") : formatBirr(r.cost, locale)}</span>}
                  />
                ))}
              </ListSheet>
            </section>
          ) : null}
        </>
      )}
    </section>
  );
}
