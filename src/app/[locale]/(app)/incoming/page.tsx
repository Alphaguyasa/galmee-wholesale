import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { CircleCheck, Search } from "lucide-react";
import { StatusBadge } from "@/components/galmee/status-badge";
import { IncomingButton } from "@/components/incoming-forms";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { countByState } from "@/lib/incoming";
import { formatBirr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listIncoming } from "@/server/dal/incoming";
import { getSession } from "@/server/dal/session";

const METHODS = ["cash", "telebirr", "cbe_birr", "bank", "chapa", "other"] as const;

export default async function IncomingPage({ params }: PageProps<"/[locale]/incoming">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;

  const [session, t, tc, format] = await Promise.all([
    getSession(),
    getTranslations("Incoming"),
    getTranslations("Cash"),
    getFormatter(),
  ]);
  const allowed = session.profile.role === "owner" || session.profile.role === "manager";
  const { rows, confirmed } = allowed ? await listIncoming() : { rows: [], confirmed: null };
  const counts = countByState(rows);
  const method = (m: string) => tc(`methods.${(METHODS as readonly string[]).includes(m) ? m : "other"}`);

  return (
    <div className="grid gap-3">
      <div className="px-4 pt-4 md:px-0 md:pt-0">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="mt-1 text-muted-foreground">{t("intro")}</p>
      </div>

      {!allowed ? (
        <p className="px-4 md:px-0">{t("notAllowed")}</p>
      ) : rows.length === 0 ? (
        <p className="px-4 text-muted-foreground md:px-0">{t("empty")}</p>
      ) : (
        <section aria-labelledby="incoming-heading">
          <h2 id="incoming-heading" className="px-4 font-bold md:px-0">
            {t("summary", { exact: counts.exact, review: counts.review })}
          </h2>
          <ul className="mt-2 divide-y divide-border border-y">
            {rows.map((r) => (
              <li key={r.eventId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:px-2">
                <span className="font-bold break-words">{r.fromName ?? (r.fromPhone ? <span dir="ltr">{r.fromPhone}</span> : t("unknownSender"))}</span>
                <span className="money font-bold whitespace-nowrap text-money-in">{formatBirr(r.amount, locale)}</span>
                <span className="col-span-2 text-sm text-muted-foreground">
                  {method(r.channel)}
                  {" · "}
                  <time dateTime={r.occurredAt}>
                    {formatEthiopianDate(r.occurredAt, locale)} {format.dateTime(new Date(r.occurredAt), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
                  </time>
                  {r.txnId ? (
                    <>
                      {" · "}
                      <span dir="ltr">{r.txnId}</span>
                    </>
                  ) : null}
                </span>
                <div className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  {r.state === "exact" ? (
                    <StatusBadge tone="ok" icon={CircleCheck}>
                      {t("state_exact")}
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="warn" icon={Search} className="max-w-full whitespace-normal">
                      {t(`state_${r.state}`, { count: r.candidates })}
                    </StatusBadge>
                  )}
                  {r.sale ? (
                    <Link
                      href={`/customers/${r.sale.customerId}/sales/${r.sale.id}`}
                      className="inline-flex min-h-12 items-center text-sm text-primary underline underline-offset-4"
                    >
                      {t("saleLink", {
                        name: r.sale.customerName,
                        amount: formatBirr(r.sale.outstanding, locale),
                        date: formatEthiopianDate(r.sale.createdAt, locale),
                      })}
                    </Link>
                  ) : null}
                </div>
                {confirmed && r.sale ? <IncomingButton eventId={r.eventId} label={t("confirm")} name={`${r.sale.customerName}, ${formatBirr(r.amount, locale)}`} /> : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 px-4 text-sm text-muted-foreground md:px-0">{t(confirmed ? "confirmHint" : "nothingApplied")}</p>
        </section>
      )}

      {confirmed && confirmed.length > 0 ? (
        <section aria-labelledby="confirmed-heading">
          <h2 id="confirmed-heading" className="px-4 font-bold md:px-0">{t("confirmedTitle")}</h2>
          <ul className="mt-2 divide-y divide-border border-y">
            {confirmed.slice(0, 30).map((c) => (
              <li key={c.eventId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:px-2">
                {c.customerId ? (
                  <Link href={`/customers/${c.customerId}`} className="inline-flex min-h-12 items-center font-bold break-words underline underline-offset-4">{c.customerName}</Link>
                ) : (
                  <span className="font-bold break-words">{c.customerName}</span>
                )}
                <span className={cn("money font-bold whitespace-nowrap", c.struckOut ? "text-muted-foreground line-through" : "text-money-in")}>{formatBirr(c.amount, locale)}</span>
                <span className="col-span-2 text-sm text-muted-foreground">
                  {method(c.method)}
                  {" · "}
                  <time dateTime={c.at}>{formatEthiopianDate(c.at, locale)}</time>
                  {c.struckOut ? <> · {t("struckOut")}</> : null}
                </span>
                <IncomingButton eventId={c.eventId} undo label={t(c.struckOut ? "backToList" : "undo")} name={`${c.customerName}, ${formatBirr(c.amount, locale)}`} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
