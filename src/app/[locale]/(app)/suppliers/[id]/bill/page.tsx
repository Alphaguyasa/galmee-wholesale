import { getTranslations, setRequestLocale } from "next-intl/server";
import { SupplierEntryForm } from "@/components/supplier-forms";
import { SupplierScreen, supplierOr404 } from "@/components/supplier-screen";
import type { AppLocale } from "@/i18n/routing";
import { addisToday } from "@/lib/daily-cash";

/** Goods taken on credit. With `amount` the goods are already in the stock and only this debt could not be written down. */
export default async function SupplierBillPage({ params, searchParams }: PageProps<"/[locale]/suppliers/[id]/bill">) {
  const [{ locale, id }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const [t, supplier] = await Promise.all([getTranslations("Suppliers"), supplierOr404(id)]);
  const start =
    typeof sp.amount === "string" && /^\d{1,9}(\.\d{1,2})?$/.test(sp.amount) ? { amount: sp.amount, note: typeof sp.note === "string" ? sp.note.slice(0, 200) : "" } : undefined;
  return (
    <SupplierScreen supplier={supplier} title={t("bill")} locale={locale as AppLocale}>
      {start ? (
        <p role="alert" className="rounded-md border border-warn p-3">
          {t("goodsInDebtNot")}
        </p>
      ) : null}
      <SupplierEntryForm supplierId={supplier.id} kind="bill" owed={supplier.balance} today={addisToday()} start={start} />
    </SupplierScreen>
  );
}
