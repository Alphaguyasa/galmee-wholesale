import { setRequestLocale } from "next-intl/server";
import { ReturnScreen } from "@/components/return-screen";
import type { AppLocale } from "@/i18n/routing";

export default async function ReturnPage({ params }: PageProps<"/[locale]/customers/[id]/sales/[saleId]/return">) {
  const { locale, id, saleId } = await params;
  setRequestLocale(locale);
  return <ReturnScreen saleId={saleId} customerId={id} locale={locale as AppLocale} />;
}
