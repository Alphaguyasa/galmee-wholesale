import { getTranslations, setRequestLocale } from "next-intl/server";
import { CalendarCheck, CalendarClock, CalendarX, Clock, MessageSquareText, Phone } from "lucide-react";
import { StatusBadge } from "@/components/galmee/status-badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { planRound, stopsToday, type RoundStop } from "@/lib/collection";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { getAgeingTotals, listAgeing } from "@/server/dal/customers";
import { getOpenPromises } from "@/server/dal/promises";
import { gradeTone } from "@/lib/grade";
import { listGrades } from "@/server/dal/grades";
import { ShieldAlert, ShieldCheck, ShieldHalf, ShieldQuestion } from "lucide-react";

const GRADE_ICONS = { A: ShieldCheck, B: ShieldHalf, C: ShieldAlert, N: ShieldQuestion } as const;

export default async function OverduePage({ params }: PageProps<"/[locale]/overdue">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;

  const [t, tp, tg, rows, totals, promises, grades] = await Promise.all([
    getTranslations("Overdue"),
    getTranslations("Promises"),
    getTranslations("Grade"),
    listAgeing(),
    getAgeingTotals(),
    getOpenPromises(),
    listGrades(),
  ]);

  const stops = planRound(rows, promises);
  const today = stops.filter((s) => s.reason !== "promised");
  const later = stops.filter((s) => s.reason === "promised");

  const buckets = [
    { key: "d0", label: t("bucket0"), total: totals.days0To30 },
    { key: "d31", label: t("bucket31"), total: totals.days31To60 },
    { key: "d60", label: t("bucket60"), total: totals.daysOver60 },
  ];

  function renderStop(stop: RoundStop) {
    const p = stop.promise;
    const a = stop.ageing;
    const grade = grades.get(stop.customerId);
    return (
      <li key={stop.customerId} className="grid gap-1.5 px-4 py-3 md:px-2">
        <span className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
          <Link
            href={`/customers/${stop.customerId}`}
            className="font-bold break-words text-primary underline underline-offset-4"
          >
            {stop.name}
          </Link>
          <span className="money whitespace-nowrap text-owed">{formatBirr(stop.owed, locale)}</span>
        </span>

        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {stop.reason === "due_today" ? (
            <StatusBadge tone="warn" icon={CalendarClock}>
              {tp("state_due_today")}
            </StatusBadge>
          ) : stop.reason === "broken" && p ? (
            <StatusBadge tone="urgent" icon={CalendarX}>
              {tp("state_broken", { days: p.daysLate })}
            </StatusBadge>
          ) : stop.reason === "promised" && p ? (
            <StatusBadge tone="neutral" icon={CalendarCheck}>
              {t("promisedFor", { date: formatEthiopianDate(p.promisedOn, locale) })}
            </StatusBadge>
          ) : null}
          {grade ? (
            <StatusBadge tone={gradeTone(grade)} icon={GRADE_ICONS[grade]}>
              {tg(`label_${grade}`)}
            </StatusBadge>
          ) : null}
          {a ? (
            <span className="inline-flex items-center gap-1.5 text-late">
              <Clock className="size-4 shrink-0" aria-hidden />
              {t("oldest", { days: a.oldestDays })}
            </span>
          ) : null}
        </span>

        {p ? (
          <span className="text-sm text-muted-foreground">
            {stop.reason !== "promised" ? (
              <>
                <time dateTime={p.promisedOn}>{formatEthiopianDate(p.promisedOn, locale)}</time>
                {" · "}
              </>
            ) : null}
            <span className="money">
              {p.amount !== null
                ? tp("promisedAmount", { amount: formatBirr(p.amount, locale) })
                : tp("promisedAll", { amount: formatBirr(p.owedAtPromise, locale) })}
            </span>
          </span>
        ) : null}

        {a ? (
          <span className="grid grid-cols-3 gap-2 text-sm text-muted-foreground">
            <span>
              <span className="block">{t("bucket0")}</span>
              <span className="money [overflow-wrap:anywhere]">{formatBirr(a.days0To30, locale)}</span>
            </span>
            <span>
              <span className="block">{t("bucket31")}</span>
              <span className="money [overflow-wrap:anywhere]">{formatBirr(a.days31To60, locale)}</span>
            </span>
            <span>
              <span className="block">{t("bucket60")}</span>
              <span className="money [overflow-wrap:anywhere]">{formatBirr(a.daysOver60, locale)}</span>
            </span>
          </span>
        ) : null}

        {stop.phone ? (
          <a
            href={`tel:${stop.phone}`}
            className="inline-flex min-h-12 items-center gap-2 justify-self-start text-sm text-primary underline underline-offset-4"
          >
            <Phone className="size-4" aria-hidden />
            <span dir="ltr">{stop.phone}</span>
          </a>
        ) : null}
      </li>
    );
  }

  return (
    <div>
      <div className="px-4 pt-4 md:px-0 md:pt-0">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
      </div>

      <dl className="mt-3 grid grid-cols-3 divide-x divide-border border-y">
        {buckets.map((b) => (
          <div key={b.key} className="grid gap-1 p-3">
            <dt className="text-sm">{b.label}</dt>
            <dd className="money text-sm [overflow-wrap:anywhere]">{formatBirr(b.total, locale)}</dd>
          </div>
        ))}
      </dl>

      {stops.length === 0 ? (
        <p className="px-4 py-8 md:px-0">{t("empty")}</p>
      ) : (
        <>
          <div className="px-4 pt-4 md:px-0">
            <Button asChild variant="outline" className="h-auto min-h-12 whitespace-normal">
              <Link href="/overdue/messages" prefetch={false}>
                <MessageSquareText aria-hidden />
                {t("messages")}
              </Link>
            </Button>
          </div>
          <section aria-labelledby="round-heading" className="mt-4">
            <h2 id="round-heading" className="px-4 text-lg font-bold md:px-0">
              {t("roundHeading", { count: stopsToday(stops) })}
            </h2>
            <p className="px-4 text-sm text-muted-foreground md:px-0">{t("roundHint")}</p>
            {today.length > 0 ? (
              <ul className="mt-2 divide-y divide-border border-y">
                {today.map(renderStop)}
              </ul>
            ) : null}
          </section>

          {later.length > 0 ? (
            <section aria-labelledby="later-heading" className="mt-6">
              <h2 id="later-heading" className="px-4 text-lg font-bold md:px-0">
                {t("laterHeading", { count: later.length })}
              </h2>
              <ul className="mt-2 divide-y divide-border border-y">
                {later.map(renderStop)}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
