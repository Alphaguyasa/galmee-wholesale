import { getTranslations, setRequestLocale } from "next-intl/server";
import { Phone } from "lucide-react";
import { PagePrintButton } from "@/components/page-print-button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { getSession } from "@/server/dal/session";
import { listQuietShops } from "@/server/dal/shop-habits";

/** Shops that used to come regularly and have stopped: who to call, and what they still owe. */
export default async function QuietShopsPage({ params }: PageProps<"/[locale]/customers/quiet">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, tr, shops, session] = await Promise.all([getTranslations("Buys"), getTranslations("Earnings"), listQuietShops(), getSession()]);

  return (
    <section className="grid max-w-2xl grid-cols-1 gap-4 p-4 md:p-0">
      <div className="grid gap-1">
        <Link href="/reports" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4 print:hidden">
          {tr("back")}
        </Link>
        <h1 className="text-[1.375rem] font-bold">{t("quietTitle")}</h1>
        <p className="hidden text-sm print:block">
          {session.tenant.name} · {formatEthiopianDate(new Date().toISOString(), locale)}
        </p>
        <p className="text-muted-foreground print:hidden">{t("quietIntro")}</p>
      </div>
      {shops === null ? (
        <p role="status">{t("tooMany")}</p>
      ) : shops.length === 0 ? (
        <p role="status">{t("quietNone")}</p>
      ) : (
        <>
          <div className="print:hidden">
            <PagePrintButton label={t("quietPrint")} />
          </div>
          <ul className="divide-y rounded-md border bg-card print:border-0">
            {shops.map((s) => (
              <li key={s.customerId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 print:break-inside-avoid print:px-0">
                <div className="grid gap-0.5">
                  <Link href={`/customers/${s.customerId}/buys`} prefetch={false} className="inline-flex min-h-12 items-center font-bold break-words text-primary underline underline-offset-4 print:min-h-0 print:text-foreground print:no-underline">
                    {s.name}
                  </Link>
                  {s.phone ? <p className="money hidden text-sm print:block">{s.phone}</p> : null}
                  <p className="text-sm">{t("quietLine", { ago: t("ago", { days: s.daysSince }), every: s.every })}</p>
                  <p className="money text-sm text-muted-foreground">{t("quietValue", { amount: formatBirr(s.value, locale) })}</p>
                  {s.balance > 0 ? <p className="money text-sm text-owed">{t("quietOwes", { amount: formatBirr(s.balance, locale) })}</p> : null}
                </div>
                {s.phone ? (
                  <a href={`tel:${s.phone}`} aria-label={t("call", { name: s.name })} className="inline-flex size-12 items-center justify-center rounded-md border hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none print:hidden">
                    <Phone className="size-5" aria-hidden />
                  </a>
                ) : null}
                {/* On paper: room to write what the shop said. */}
                <div aria-hidden className="col-span-2 hidden h-10 items-end gap-2 text-sm print:flex">
                  {t("quietSaid")}
                  <span className="grow border-b border-dotted border-foreground" />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
