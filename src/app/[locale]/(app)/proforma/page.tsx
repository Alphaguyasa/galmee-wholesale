import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { ProformaMaker } from "@/components/galmee/proforma-maker";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisToday } from "@/lib/daily-cash";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { newProforma, proformaNumber, proformaStrings } from "@/lib/galmee/proforma";
import { getCustomer } from "@/server/dal/customers";
import { listPriceListItems } from "@/server/dal/items";
import { getSession } from "@/server/dal/session";
import { isWholesaleCustomer } from "@/server/dal/wholesale-prices";
import { uuidParam } from "@/server/validation";

/** A price offer for an office, a school or a shop: opened from a shop's page it has the shop's name and its prices. */
export default async function ProformaPage({ params, searchParams }: PageProps<"/[locale]/proforma">) {
  const [{ locale: rawLocale }, { shop: asked }] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (asked !== undefined && !uuidParam.safeParse(asked).success) notFound();
  const shopId = typeof asked === "string" ? asked : null;
  const [{ tenant, userId }, shop, wholesaleBuyer, { items }, t] = await Promise.all([
    getSession(),
    shopId ? getCustomer(shopId) : null,
    shopId ? isWholesaleCustomer(shopId) : false,
    listPriceListItems(locale),
    getTranslations("PriceList"),
  ]);
  if (shopId && !shop) notFound();
  const today = addisToday();
  const s = proformaStrings(locale);
  const prices = items
    .map((i) => ({ name: `${i.name} (${i.unit})`, price: wholesaleBuyer && i.wholesalePrice !== null ? i.wholesalePrice : i.price }))
    .filter((i) => i.price > 0)
    .sort((a, b) => a.name.localeCompare(b.name, locale));

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5 px-4 pt-4 pb-6 md:px-0 md:pt-0 print:max-w-none print:p-0">
      <div className="grid gap-1 print:hidden">
        <Link href={shop ? `/customers/${shop.id}` : "/items/price-list"} className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          {shop ? shop.name : t("title")}
        </Link>
        <h1 className="text-[1.5625rem] leading-tight font-bold">{s.title}</h1>
        <p className="text-muted-foreground">{s.intro}</p>
      </div>
      <ProformaMaker
        lang={locale}
        scope={`wholesale:${tenant.id}:${userId}`}
        today={today}
        business={{ name: tenant.name, logoUrl: tenant.logoUrl }}
        start={newProforma({ source: shop ? `shop:${shop.id}` : "", customer: shop?.name, number: proformaNumber(isoToEth(today), 1), lang: locale })}
        prices={prices}
      />
    </div>
  );
}
