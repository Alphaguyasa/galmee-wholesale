import { setRequestLocale } from "next-intl/server";
import { ReturnScreen } from "@/components/return-screen";
import type { AppLocale } from "@/i18n/routing";

export default async function CashReturnPage({ params }: PageProps<"/[locale]/cash/sales/[saleId]/return">) {
  const { locale, saleId } = await params;
  setRequestLocale(locale);
  return <ReturnScreen saleId={saleId} customerId={null} locale={locale as AppLocale} />;
}
