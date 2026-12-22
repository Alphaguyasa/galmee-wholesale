import { getTranslations, setRequestLocale } from "next-intl/server";
import { PriceRow } from "@/components/price-row";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { getSession } from "@/server/dal/session";
import { getPriceCheck } from "@/server/dal/shelf";

export default async function PriceCheckPage({ params }: PageProps<"/[locale]/items/prices">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, ti, session] = await Promise.all([getTranslations("PriceCheck"), getTranslations("Items"), getSession()]);
  if (session.profile.role === "staff") redirect({ href: "/items", locale });
  const { problems, markup } = await getPriceCheck(locale);
  const percent = (m: number) => Math.round(m * 1000) / 10;

  return (
    <section className="grid max-w-xl gap-4 p-4 md:p-0">
      <Link href="/items" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {ti("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {problems.length === 0 ? (
        <p role="status">{t("none")}</p>
      ) : (
        <>
          <div className="grid gap-1">
            <p className="font-bold">{t("found", { count: problems.length })}</p>
            {markup.retail !== null ? <p className="money text-sm text-muted-foreground">{t("usualRetail", { percent: percent(markup.retail) })}</p> : null}
            {markup.wholesale !== null ? (
              <p className="money text-sm text-muted-foreground">{t("usualWholesale", { percent: percent(markup.wholesale) })}</p>
            ) : null}
          </div>
          <ul className="divide-y rounded-md border bg-card">
            {problems.map((p) => (
              <PriceRow key={`${p.id}-${p.kind}`} problem={p} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
