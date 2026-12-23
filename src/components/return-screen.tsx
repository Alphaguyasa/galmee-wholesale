import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ReturnForm } from "@/components/return-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { getCustomer } from "@/server/dal/customers";
import { getSaleReturns } from "@/server/dal/returns";
import { getSaleReceipt, saleHref } from "@/server/dal/sales";
import { getSession, redirectTo } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/**
 * Take a sale back, all of it or some of it (owner and managers): stock, debt and money are put right together.
 * `customerId` is null for a sale to a buyer who is not in the book: then only stock and money.
 */
export async function ReturnScreen({ saleId, customerId, locale }: { saleId: string; customerId: string | null; locale: AppLocale }) {
  if ((customerId !== null && !uuidParam.safeParse(customerId).success) || !uuidParam.safeParse(saleId).success) notFound();
  const [{ profile }, sale, back, customer, t] = await Promise.all([
    getSession(),
    getSaleReceipt(saleId, customerId, locale),
    getSaleReturns(saleId),
    customerId ? getCustomer(customerId) : null,
    getTranslations("SaleReturn"),
  ]);
  if (!sale || !back || (customerId && !customer)) notFound();
  const receipt = saleHref(customerId, saleId);
  if (profile.role !== "owner" && profile.role !== "manager") return redirectTo(receipt);

  return (
    <div className="grid max-w-md gap-5 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <div className="grid gap-1">
        <Link href={receipt} className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
          {t("backToSale")}
        </Link>
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="num text-muted-foreground">
          {[sale.ref, formatEthiopianDate(sale.createdAt, locale), formatBirr(sale.total, locale), sale.customerName].filter(Boolean).join(" · ")}
        </p>
      </div>
      <ReturnForm
        saleId={saleId}
        receiptHref={receipt}
        lines={sale.lines.map((l) => ({ ...l, returned: back.returnedByLine.get(l.lineId) ?? 0 }))}
        credit={customer && sale.paid < sale.total ? { name: customer.name, onCredit: sale.total - sale.paid, alreadyOffDebt: back.offDebt, balance: customer.balance } : null}
        paidWith={sale.method}
      />
    </div>
  );
}
