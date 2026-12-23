import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Check, Plus } from "lucide-react";
import { PrintReceiptButton } from "@/components/galmee/print-receipt-button";
import { Receipt } from "@/components/galmee/receipt";
import { ReceiptWidthToggle, receiptWidthParam } from "@/components/receipt-width-toggle";
import { SaleReturns } from "@/components/sale-returns";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { cn } from "@/lib/utils";
import { creditSaleReceiptData } from "@/lib/wholesale-receipt";
import { getSaleReturns } from "@/server/dal/returns";
import { getSaleReceipt, saleHref } from "@/server/dal/sales";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

const RECEIPT_ID = "sale-receipt";

/** The receipt of a sale to a buyer who is not in the book. */
export default async function CashReceiptPage({ params, searchParams }: PageProps<"/[locale]/cash/sales/[saleId]">) {
  const [{ locale: rawLocale, saleId }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(saleId).success) notFound();
  const width = receiptWidthParam(sp.w);
  const [{ tenant, profile }, t, tCash, tSale, sale, back] = await Promise.all([
    getSession(),
    getTranslations("Receipt"),
    getTranslations("Cash"),
    getTranslations("CashSale"),
    getSaleReceipt(saleId, null, locale),
    getSaleReturns(saleId),
  ]);
  if (!sale) notFound();
  const data = creditSaleReceiptData(sale, { tenant: { name: tenant.name }, lang: locale, ethDate: formatEthiopianDate(sale.createdAt, locale) });

  return (
    <div className="grid max-w-md gap-4 px-4 pt-4 md:px-0 md:pt-0 print:p-0">
      <Link href="/cash" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4 print:hidden">
        {tCash("title")}
      </Link>
      {sp.new === "1" ? (
        <>
          <p role="status" className="flex items-center gap-2 rounded-md border border-paid p-3 text-paid print:hidden">
            <Check className="size-5 shrink-0" aria-hidden />
            {t("saleSaved")}
          </p>
          <Link href="/cash/sell" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-auto min-h-12 whitespace-normal print:hidden")}>
            <Plus className="size-5" aria-hidden />
            {tSale("next")}
          </Link>
        </>
      ) : null}
      <h1 className="sr-only">{t("saleTitle", { ref: sale.ref })}</h1>
      <ReceiptWidthToggle href={saleHref(null, sale.id)} width={width} label={t("widthLabel")} labels={{ 58: t("width58"), 80: t("width80") }} />
      <div className="overflow-x-auto print:overflow-visible">
        <Receipt data={data} width={width} id={RECEIPT_ID} className="mx-0" />
      </div>
      <div className="print:hidden">
        <PrintReceiptButton targetId={RECEIPT_ID} label={t("print")} />
      </div>
      {back ? <SaleReturns sale={sale} back={back} canReturn={profile.role === "owner" || profile.role === "manager"} /> : null}
    </div>
  );
}
