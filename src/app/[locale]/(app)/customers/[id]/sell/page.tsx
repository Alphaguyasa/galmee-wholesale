import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CreditSaleForm } from "@/components/credit-sale-form";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { packFor } from "@/lib/packs";
import { getCustomer, getStatement } from "@/server/dal/customers";
import { listItems } from "@/server/dal/items";
import { getLastSale } from "@/server/dal/shop-habits";
import { sameAgain } from "@/lib/shop-habits";
import { uuidParam } from "@/server/validation";
import { canSellWholesale, effectivePrice } from "@/lib/wholesale-price";
import { mayAgree } from "@/server/dal/sales";
import { listPacksByUnit } from "@/server/dal/packs";
import { getSession } from "@/server/dal/session";
import { isWholesaleCustomer, staffSellsWholesale } from "@/server/dal/wholesale-prices";
import { CeilingNote } from "@/components/ceiling-note";
import { GradeChip } from "@/components/grade-chip";
import { suggestCeiling } from "@/lib/credit-ceiling";
import { canSeeGradeNumbers, showOwnerDecidesHint } from "@/lib/grade";
import { countsForCustomer } from "@/lib/galmee/repayment-void";
import { getStatementMarks } from "@/server/dal/repayment-voids";
import { getCustomerGrade } from "@/server/dal/grades";

export default async function SellPage({ params }: PageProps<"/[locale]/customers/[id]/sell">) {
  const { locale: rawLocale, id } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success) notFound();

  const [t, tc, tg, customer, items, session, wholesaleBuyer, grade, statement, marks, last, staffReady] = await Promise.all([
    getTranslations("Sales"),
    getTranslations("Customers"),
    getTranslations("Grade"),
    getCustomer(id),
    listItems("", locale),
    getSession(),
    isWholesaleCustomer(id),
    getCustomerGrade(id),
    getStatement(id),
    getStatementMarks(id),
    getLastSale(id, locale),
    staffSellsWholesale(),
  ]);
  if (!customer) notFound();
  const ceiling = suggestCeiling(statement.filter((row) => countsForCustomer(marks.get(row.id))), new Date().toISOString());

  // The same rule the server applies when the sale is saved (recordCreditSale), so the form shows what is charged.
  const role = session.profile.role;
  const packs = await listPacksByUnit(items);
  const inStock = items
    .map((i) => ({ ...i, pack: packFor(packs.get(i.id) ?? []) }))
    .filter((i) => i.onHand > 0 || i.pack)
    .sort((a, b) => a.name.localeCompare(b.name, locale))
    .map(({ id: itemId, name, unit, price, wholesalePrice, onHand, cost, pack }) => ({
      id: itemId,
      name,
      unit,
      price: effectivePrice({ retail: price, wholesale: wholesalePrice, wholesaleCustomer: wholesaleBuyer, role, staffReady }).price,
      onHand,
      pack,
      ...(mayAgree(role) ? { cost } : {}),
    }));
  const again = last ? sameAgain(last.lines, new Set(inStock.map((i) => i.id))) : null;
  const pricing = !wholesaleBuyer ? null : canSellWholesale(role, staffReady) ? "wholesale" : "retailStaff";

  return (
    <section className="grid max-w-md gap-4 p-4 md:p-0">
      <Link href={`/customers/${customer.id}`} className="inline-flex min-h-12 items-center text-primary underline underline-offset-4">
        {tc("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold break-words">{t("title", { name: customer.name })}</h1>
        <p className="money">
          {tc("owesNow", { amount: formatBirr(customer.balance, locale) })}
          {customer.creditLimit !== null ? ` · ${tc("creditLimitLabel")} ${formatBirr(customer.creditLimit, locale)}` : null}
        </p>
        {grade ? <GradeChip grade={grade} showNumbers={canSeeGradeNumbers(role)} /> : null}
        {ceiling ? <CeilingNote suggestion={ceiling} locale={locale} /> : null}
        {showOwnerDecidesHint(grade?.grade ?? null, customer.balance, customer.creditLimit) ? (
          <p role="note" className="text-sm text-muted-foreground">
            {tg("ownerDecides")}
          </p>
        ) : null}
        {pricing ? (
          <p role="note" className={`text-sm ${pricing === "wholesale" ? "font-bold text-primary" : "text-muted-foreground"}`}>
            {pricing === "wholesale" ? t("wholesalePrices") : t("wholesaleStaffRetail")}
          </p>
        ) : null}
      </div>
      {inStock.length === 0 ? (
        <p className="rounded-md border p-3">
          {t("noItems")}{" "}
          <Link href="/items" className="text-primary underline underline-offset-4">
            {t("goToStock")}
          </Link>
        </p>
      ) : (
        <CreditSaleForm
          userId={session.userId}
          customerId={customer.id}
          items={inStock}
          mayAgree={mayAgree(role)}
          balance={customer.balance}
          ceiling={ceiling?.ceiling ?? null}
          last={
            last && again
              ? { date: formatEthiopianDate(last.at, locale), lines: again.lines, missing: [...new Set(last.lines.filter((l) => again.missing.includes(l.itemId)).map((l) => l.name))] }
              : null
          }
        />
      )}
    </section>
  );
}
