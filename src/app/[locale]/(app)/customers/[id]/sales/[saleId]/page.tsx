import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Check } from "lucide-react";
import { PrintReceiptButton } from "@/components/galmee/print-receipt-button";
import { Receipt } from "@/components/galmee/receipt";
import { ReceiptTelegram } from "@/components/receipt-telegram";
import { SendText } from "@/components/galmee/send-text";
import { getReceiptTelegram, getReceiptText } from "@/server/dal/receipt-telegram";
import { ReceiptWidthToggle, receiptWidthParam } from "@/components/receipt-width-toggle";
import { ForgetDraft } from "@/components/forget-draft";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { creditSaleReceiptData } from "@/lib/wholesale-receipt";
import { SaleReturns } from "@/components/sale-returns";
import { getSaleReturns } from "@/server/dal/returns";
import { getSaleReceipt, saleHref } from "@/server/dal/sales";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

const RECEIPT_ID = "sale-receipt";

export default async function SaleReceiptPage({ params, searchParams }: PageProps<"/[locale]/customers/[id]/sales/[saleId]">) {
  const [{ locale: rawLocale, id, saleId }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success || !uuidParam.safeParse(saleId).success) notFound();
  const width = receiptWidthParam(sp.w);

  const [{ tenant, profile, userId }, t, sale, back] = await Promise.all([getSession(), getTranslations("Receipt"), getSaleReceipt(saleId, id, locale), getSaleReturns(saleId)]);
  if (!sale) notFound();
  const [telegram, message] = await Promise.all([getReceiptTelegram("sale", sale.id, id), getReceiptText("sale", sale.id, id).catch(() => null)]);

  const data = creditSaleReceiptData(sale, {
    tenant: { name: tenant.name },
    lang: locale,
    ethDate: formatEthiopianDate(sale.createdAt, locale),
    footer: sale.dueDate ? t("payBackBy", { date: formatEthiopianDate(sale.dueDate, locale) }) : undefined,
  });

  return (
    <div className="grid max-w-md gap-4 px-4 pt-4 md:px-0 md:pt-0 print:p-0">
      <Link
        href={`/customers/${id}`}
        className="inline-flex min-h-12 items-center text-primary underline underline-offset-4 print:hidden"
      >
        {t("backToCustomer", { name: sale.customerName })}
      </Link>
      {sp.new === "1" ? (
        <p role="status" className="flex items-center gap-2 rounded-md border border-paid p-3 text-paid print:hidden">
          <Check className="size-5 shrink-0" aria-hidden />
          {t("saleSaved")}
          <ForgetDraft userId={userId} buyer={id} />
        </p>
      ) : null}
      <h1 className="sr-only">{t("saleTitle", { ref: sale.ref })}</h1>
      <ReceiptWidthToggle
        href={saleHref(id, sale.id)}
        width={width}
        label={t("widthLabel")}
        labels={{ 58: t("width58"), 80: t("width80") }}
      />
      <div className="overflow-x-auto print:overflow-visible">
        <Receipt data={data} width={width} id={RECEIPT_ID} className="mx-0" />
      </div>
      <div className="print:hidden">
        <PrintReceiptButton targetId={RECEIPT_ID} label={t("print")} />
      </div>
      {message ? <SendText phone={message.phone} text={message.text} lang={locale} /> : null}
      {telegram ? <ReceiptTelegram kind="sale" id={sale.id} customerId={id} {...telegram} /> : null}
      {back ? <SaleReturns sale={sale} back={back} canReturn={profile.role === "owner" || profile.role === "manager"} /> : null}
    </div>
  );
}
