import { getTranslations, setRequestLocale } from "next-intl/server";
import { Phone } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatBirr } from "@/lib/money";
import { listQuietShops } from "@/server/dal/shop-habits";

/** Shops that used to come regularly and have stopped: who to call, and what they still owe. */
export default async function QuietShopsPage({ params }: PageProps<"/[locale]/customers/quiet">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, tr, shops] = await Promise.all([getTranslations("Buys"), getTranslations("Earnings"), listQuietShops()]);

  return (
    <section className="grid max-w-2xl grid-cols-1 gap-4 p-4 md:p-0">
      <div className="grid gap-1">
        <Link href="/reports" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
          {tr("back")}
        </Link>
        <h1 className="text-[1.375rem] font-bold">{t("quietTitle")}</h1>
        <p className="text-muted-foreground">{t("quietIntro")}</p>
      </div>
      {shops === null ? (
        <p role="status">{t("tooMany")}</p>
      ) : shops.length === 0 ? (
        <p role="status">{t("quietNone")}</p>
      ) : (
        <ul className="divide-y rounded-md border bg-card">
          {shops.map((s) => (
            <li key={s.customerId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3">
              <div className="grid gap-0.5">
                <Link href={`/customers/${s.customerId}/buys`} prefetch={false} className="inline-flex min-h-12 items-center font-bold break-words text-primary underline underline-offset-4">
                  {s.name}
                </Link>
                <p className="text-sm">{t("quietLine", { ago: t("ago", { days: s.daysSince }), every: s.every })}</p>
                <p className="money text-sm text-muted-foreground">{t("quietValue", { amount: formatBirr(s.value, locale) })}</p>
                {s.balance > 0 ? <p className="money text-sm text-owed">{t("quietOwes", { amount: formatBirr(s.balance, locale) })}</p> : null}
              </div>
              {s.phone ? (
                <a href={`tel:${s.phone}`} aria-label={t("call", { name: s.name })} className="inline-flex size-12 items-center justify-center rounded-md border hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
                  <Phone className="size-5" aria-hidden />
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
