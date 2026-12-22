import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatBirr, formatQty } from "@/lib/money";
import { SLOW_DAYS } from "@/lib/slow-stock";
import { getSession } from "@/server/dal/session";
import { getSlowStock } from "@/server/dal/shelf";

export default async function SlowStockPage({ params, searchParams }: PageProps<"/[locale]/items/slow">) {
  const [{ locale: rawLocale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, ti, session] = await Promise.all([getTranslations("SlowStock"), getTranslations("Items"), getSession()]);
  if (session.profile.role === "staff") redirect({ href: "/items", locale });
  const days = SLOW_DAYS.find((d) => String(d) === sp.days) ?? 60;
  const { rows, total } = await getSlowStock(days, locale);

  return (
    <section className="grid max-w-2xl gap-4 p-4 md:p-0">
      <Link href="/items" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {ti("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <nav aria-label={t("range")} className="grid grid-cols-3 gap-1 rounded-md border bg-card p-1">
        {SLOW_DAYS.map((d) => (
          <Link
            key={d}
            href={`/items/slow?days=${d}`}
            aria-current={d === days ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center rounded text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${
              d === days ? "bg-primary font-bold text-primary-foreground" : "hover:bg-muted"
            }`}
          >
            {t("days", { days: d })}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p role="status">{t("none", { days })}</p>
      ) : (
        <>
          <div className="grid gap-0.5">
            <p>{t("total", { count: rows.length })}</p>
            <p className="money text-[1.75rem] leading-tight font-bold">{formatBirr(total, locale)}</p>
          </div>
          <ul className="divide-y rounded-md border bg-card">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/items/${r.id}`}
                  prefetch={false}
                  className="flex min-h-14 items-start justify-between gap-3 p-3 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                >
                  <span className="grid min-w-0 gap-0.5">
                    <span className="font-bold break-words">{r.name}</span>
                    <span className="text-sm text-muted-foreground">{t(r.lastSoldDay ? "idle" : "never", { days: r.idleDays })}</span>
                  </span>
                  <span className="grid shrink-0 justify-items-end gap-0.5">
                    <span className="money font-bold">{formatBirr(r.value, locale)}</span>
                    <span className="money text-sm text-muted-foreground">
                      {formatQty(r.qty)} {r.unit}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
