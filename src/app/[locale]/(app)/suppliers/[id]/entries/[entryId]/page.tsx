import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StrikeOutForm } from "@/components/supplier-forms";
import { SupplierScreen, supplierOr404 } from "@/components/supplier-screen";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";

/** A row written down by mistake: struck out with a reason, never erased. */
export default async function StrikeOutPage({ params }: PageProps<"/[locale]/suppliers/[id]/entries/[entryId]">) {
  const { locale: rawLocale, id, entryId } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, supplier] = await Promise.all([getTranslations("Suppliers"), supplierOr404(id)]);
  const entry = supplier.entries.find((e) => e.id === entryId);
  if (!entry || entry.voidReason !== null) notFound();
  return (
    <SupplierScreen supplier={supplier} title={t("strikeOutTitle")} locale={locale}>
      <div className="grid gap-1 rounded-md border bg-card p-4">
        <p className="font-bold">{t(entry.kind)}</p>
        <p className="money text-2xl">{formatBirr(entry.amount, locale)}</p>
        <p className="text-sm break-words text-muted-foreground">{[formatEthiopianDate(entry.day, locale), entry.note].filter(Boolean).join(" · ")}</p>
      </div>
      <p>{t("strikeOutHint")}</p>
      <StrikeOutForm supplierId={supplier.id} entryId={entry.id} />
    </SupplierScreen>
  );
}
