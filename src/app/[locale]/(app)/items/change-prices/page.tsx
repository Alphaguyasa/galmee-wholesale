import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChangePrices } from "@/components/change-prices";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { getSession } from "@/server/dal/session";
import { listPricedItems } from "@/server/dal/shelf";

/** All selling and wholesale prices on one screen, to change many at once (owner and managers: it shows costs). */
export default async function ChangePricesPage({ params }: PageProps<"/[locale]/items/change-prices">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, ti, session] = await Promise.all([getTranslations("ChangePrices"), getTranslations("Items"), getSession()]);
  if (session.profile.role === "staff") redirect({ href: "/items", locale });
  const items = (await listPricedItems(locale)).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="grid max-w-xl gap-4 p-4 md:p-0">
      <Link href="/items" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {ti("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {items.length === 0 ? <p role="status">{t("noItems")}</p> : <ChangePrices items={items} />}
    </section>
  );
}
