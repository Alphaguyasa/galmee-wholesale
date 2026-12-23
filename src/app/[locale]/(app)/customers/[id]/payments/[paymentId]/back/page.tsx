import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { takeRepaymentBack } from "@/actions/repayment-void";
import { RepaymentVoidForm } from "@/components/galmee/repayment-void-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisToday } from "@/lib/daily-cash";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { voidStrings } from "@/lib/galmee/repayment-void";
import { formatBirr } from "@/lib/money";
import { getPaymentReceipt } from "@/server/dal/customers";
import { getRepaymentVoid } from "@/server/dal/repayment-voids";
import { getSession, redirectTo } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** Take back a repayment written down by mistake (owner and managers). */
export default async function RepaymentBackPage({ params }: PageProps<"/[locale]/customers/[id]/payments/[paymentId]/back">) {
  const { locale: rawLocale, id, paymentId } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success || !uuidParam.safeParse(paymentId).success) notFound();
  const [{ profile }, payment, undo, t] = await Promise.all([getSession(), getPaymentReceipt(paymentId, id), getRepaymentVoid(paymentId), getTranslations("Receipt")]);
  if (!payment || !undo.available) notFound();
  if (undo.taken || (profile.role !== "owner" && profile.role !== "manager")) return redirectTo(`/customers/${id}/payments/${paymentId}`);
  const s = voidStrings(locale);

  return (
    <div className="grid max-w-md gap-5 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <div className="grid gap-1">
        <Link href={`/customers/${id}`} className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
          {t("backToCustomer", { name: payment.customerName })}
        </Link>
        <h1 className="text-[1.375rem] font-bold">{s.title}</h1>
        <p>{s.lead}</p>
      </div>
      <div className="grid gap-1 rounded-md border bg-card p-4">
        <p className="font-bold break-words">{payment.customerName}</p>
        <p className="money text-2xl">{formatBirr(payment.amount, locale)}</p>
        <p className="text-sm break-words text-muted-foreground">{[payment.ref, formatEthiopianDate(payment.createdAt, locale)].filter(Boolean).join(" · ")}</p>
      </div>
      {addisToday(new Date(payment.createdAt)) !== addisToday() ? <p className="rounded-md bg-warn/10 p-3 text-sm font-semibold text-warn">{s.otherDay}</p> : null}
      <RepaymentVoidForm lang={locale} paymentId={payment.id} backHref={`/${locale}/customers/${id}`} onVoid={takeRepaymentBack} />
    </div>
  );
}
