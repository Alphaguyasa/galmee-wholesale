import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { z } from "zod";
import { LoadoutPrintButton } from "@/components/loadout-print-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { addisDay, isoToJdn, shiftDay } from "@/lib/galmee/eth-calendar";
import { formatBirr, formatQty } from "@/lib/money";
import { getLoadout } from "@/server/dal/loadout";
import { getSession } from "@/server/dal/session";

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => {
  try { isoToJdn(d); return true; } catch { return false; }
});

export default async function LoadoutPage({ params, searchParams }: PageProps<"/[locale]/loadout">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const today = addisDay();
  const asked = daySchema.safeParse((await searchParams).day);
  const day = asked.success && asked.data <= today ? asked.data : today;

  const [t, session, sheet] = await Promise.all([getTranslations("Loadout"), getSession(), getLoadout(day, locale)]);
  const dayLabel = formatEthiopianDate(day, locale);
  const nav = "inline-flex h-11 items-center gap-1 rounded-md border px-3 text-sm font-semibold hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

  return (
    <div className="grid gap-4 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <div className="grid gap-1 print:hidden">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/loadout?day=${shiftDay(day, -1)}`} className={nav} aria-label={t("previousDay")}>
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
        <span className="min-w-0 grow text-center font-semibold sm:grow-0">{day === today ? t("today", { date: dayLabel }) : dayLabel}</span>
        {day < today ? (
          <Link href={`/loadout?day=${shiftDay(day, 1)}`} className={nav} aria-label={t("nextDay")}>
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        ) : null}
        {sheet.drops.length > 0 ? <LoadoutPrintButton label={t("print")} /> : null}
      </div>

      {sheet.drops.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center">{t("empty")}</p>
      ) : (
        <article className="grid gap-5 rounded-lg border bg-card p-4 text-card-foreground print:border-0 print:p-0">
          <header className="grid gap-0.5 border-b pb-2">
            <p className="font-bold">{session.tenant.name}</p>
            <h2 className="text-lg font-bold">{t("title")} · {dayLabel}</h2>
            <p className="text-sm text-muted-foreground">
              {t("summary", { shops: sheet.drops.length, total: formatBirr(sheet.total, locale), unpaid: formatBirr(sheet.unpaid, locale) })}
            </p>
          </header>

          <section aria-labelledby="loadout-pick" className="grid gap-1">
            <h3 id="loadout-pick" className="font-bold">{t("pickHeading")}</h3>
            <ul className="divide-y">
              {sheet.pick.map((p) => (
                <li key={p.itemId} className="flex items-baseline gap-3 py-1.5">
                  <span aria-hidden className="inline-block size-4 shrink-0 self-center rounded-sm border-2 border-foreground/50" />
                  <span className="min-w-0 grow break-words font-semibold">{p.name}</span>
                  <span className="num shrink-0 text-right">
                    {formatQty(p.qty)} {p.unit}
                    <span className="block text-xs text-muted-foreground">{t("shops", { count: p.shops })}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="loadout-drops" className="grid gap-3">
            <h3 id="loadout-drops" className="font-bold">{t("dropsHeading")}</h3>
            <ol className="grid gap-3">
              {sheet.drops.map((d, i) => (
                <li key={d.customerId} className="grid gap-1 rounded-md border p-3 break-inside-avoid">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 break-words font-bold">
                      <span className="num mr-1.5">{i + 1}.</span>
                      {d.customerName}
                    </span>
                    <span className="num shrink-0 text-sm font-semibold">{formatBirr(d.total, locale)}</span>
                  </div>
                  <ul className="text-sm">
                    {d.lines.map((l) => (
                      <li key={l.itemId} className="flex justify-between gap-2">
                        <span className="min-w-0 break-words">{l.name}</span>
                        <span className="num shrink-0">{formatQty(l.qty)} {l.unit}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    {t("sales", { count: d.saleCount })}
                    {d.unpaid > 0 ? ` · ${t("toCollect", { amount: formatBirr(d.unpaid, locale) })}` : ` · ${t("paid")}`}
                  </p>
                  <p className="mt-1 flex items-end gap-2 text-xs">
                    {t("signature")}
                    <span aria-hidden className="inline-block h-5 grow border-b border-dashed border-foreground/40" />
                  </p>
                </li>
              ))}
            </ol>
          </section>
          {sheet.capped ? <p className="text-xs text-muted-foreground">{t("capped")}</p> : null}
        </article>
      )}
    </div>
  );
}
