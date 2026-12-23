import { getTranslations, setRequestLocale } from "next-intl/server";
import { SupplierEntryForm } from "@/components/supplier-forms";
import { SupplierScreen, supplierOr404 } from "@/components/supplier-screen";
import type { AppLocale } from "@/i18n/routing";
import { addisToday } from "@/lib/daily-cash";

export default async function SupplierPaymentPage({ params }: PageProps<"/[locale]/suppliers/[id]/pay">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, supplier] = await Promise.all([getTranslations("Suppliers"), supplierOr404(id)]);
  return (
    <SupplierScreen supplier={supplier} title={t("payment")} locale={locale as AppLocale}>
      <SupplierEntryForm supplierId={supplier.id} kind="payment" owed={supplier.balance} today={addisToday()} />
    </SupplierScreen>
  );
}
