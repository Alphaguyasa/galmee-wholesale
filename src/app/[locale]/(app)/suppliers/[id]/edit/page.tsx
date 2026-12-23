import { getTranslations, setRequestLocale } from "next-intl/server";
import { SupplierForm } from "@/components/supplier-forms";
import { SupplierScreen, supplierOr404 } from "@/components/supplier-screen";
import type { AppLocale } from "@/i18n/routing";

export default async function EditSupplierPage({ params }: PageProps<"/[locale]/suppliers/[id]/edit">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, supplier] = await Promise.all([getTranslations("Suppliers"), supplierOr404(id)]);
  return (
    <SupplierScreen supplier={supplier} title={t("edit")} locale={locale as AppLocale}>
      <SupplierForm supplier={supplier} />
    </SupplierScreen>
  );
}
