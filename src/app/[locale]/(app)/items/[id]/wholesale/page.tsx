import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { WholesalePriceForm } from "@/components/wholesale-price-form";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatBirr } from "@/lib/money";
import { canSetWholesale, discountPercent } from "@/lib/wholesale-price";
import { getItem } from "@/server/dal/items";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

export default async function WholesalePricePage({ params }: PageProps<"/[locale]/items/[id]/wholesale">) {
  const { locale: rawLocale, id } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success) notFound();

  const [t, item, session] = await Promise.all([getTranslations("Items"), getItem(id, locale), getSession()]);
  if (!item) notFound();
  // Only the owner or a manager sets prices; staff go back to the item list.
  if (!canSetWholesale(session.profile.role)) redirect({ href: "/items", locale });
  const off = discountPercent(item.price, item.wholesalePrice);

  return (
    <section className="grid max-w-md gap-4 p-4 md:p-0">
      <Link href="/items" className="inline-flex min-h-12 items-center text-primary underline underline-offset-4">
        {t("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold break-words">{t("wholesaleTitle", { name: item.name })}</h1>
        <p className="money">{t("pricePer", { price: formatBirr(item.price, locale), unit: item.unit })}</p>
        {off !== null ? <p className="money text-sm text-muted-foreground">{t("wholesaleOff", { percent: off })}</p> : null}
      </div>
      <WholesalePriceForm itemId={item.id} unit={item.unit} current={item.wholesalePrice} />
    </section>
  );
}
