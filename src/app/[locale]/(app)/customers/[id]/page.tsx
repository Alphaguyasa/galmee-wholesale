import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowDownLeft, ArrowUpRight, CalendarCheck, CalendarClock, CalendarX, Check, ChevronDown, Download, FileText, Handshake, Pencil, Phone, Printer, ShoppingBasket, TriangleAlert } from "lucide-react";
import { StatusBadge } from "@/components/galmee/status-badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { proformaStrings } from "@/lib/galmee/proforma";
import { formatBirr } from "@/lib/money";
import { getCustomer, getCustomerDetails, getStatement, STATEMENT_ROWS } from "@/server/dal/customers";
import { getCustomerPromises, type PromiseDTO } from "@/server/dal/promises";
import { countsForCustomer, voidStrings } from "@/lib/galmee/repayment-void";
import { getStatementMarks } from "@/server/dal/repayment-voids";
import { getSession } from "@/server/dal/session";
import { isWholesaleCustomer } from "@/server/dal/wholesale-prices";
import { WholesaleBuyerToggle } from "@/components/wholesale-buyer-toggle";
import { canEditCustomer } from "@/lib/customer-edit";
import { canSetWholesale } from "@/lib/wholesale-price";
import { uuidParam } from "@/server/validation";
import { CustomerSmsForm } from "@/components/customer-sms-form";
import { canSetCustomerSms } from "@/lib/weekly-sms";
import { getCustomerSms } from "@/server/dal/sms";
import { CeilingNote } from "@/components/ceiling-note";
import { GradeChip } from "@/components/grade-chip";
import { suggestCeiling } from "@/lib/credit-ceiling";
import { canSeeGradeNumbers } from "@/lib/grade";
import { getCustomerGrade } from "@/server/dal/grades";
import { CustomerStatementSend } from "@/components/customer-statement-send";
import { CustomerTelegramInvite } from "@/components/customer-telegram-invite";
import { StatementShareButton } from "@/components/statement-share-button";
import { statementShareText } from "@/lib/statement-share";
import { disconnectCustomerTelegram } from "@/actions/telegram";
import { listCustomerTelegramLinks } from "@/server/dal/telegram";
import { TapForm } from "@/components/galmee/tap-form";

export default async function CustomerPage({ params, searchParams }: PageProps<"/[locale]/customers/[id]">) {
  const [{ locale: rawLocale, id }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success) notFound();

  const [details, t, ts, tb, tr, tst, tp, tsms, tg, ttg, customer, statement, marks, promises, session, wholesaleBuyer, sms, grade, tgLinks] = await Promise.all([
    getCustomerDetails(id),
    getTranslations("Customers"),
    getTranslations("Sales"),
    getTranslations("Buys"),
    getTranslations("Receipt"),
    getTranslations("Statement"),
    getTranslations("Promises"),
    getTranslations("Sms"),
    getTranslations("Grade"),
    getTranslations("CustomerTelegram"),
    getCustomer(id),
    getStatement(id),
    getStatementMarks(id),
    getCustomerPromises(id),
    getSession(),
    isWholesaleCustomer(id),
    getCustomerSms(id),
    getCustomerGrade(id),
    listCustomerTelegramLinks(id),
  ]);
  if (!customer) notFound();
  const words = voidStrings(locale);
  // A mistake that was taken back says nothing about how the shop pays, and only confuses the shop itself.
  const real = statement.filter((row) => countsForCustomer(marks.get(row.id)));
  const ceiling = suggestCeiling(real, new Date().toISOString());

  const owes = customer.balance > 0;
  const showAll = sp.all === "1";
  const overLimit = owes && customer.creditLimit !== null && customer.balance > customer.creditLimit;

  return (
    <div>
      <div className="px-4 pt-4 md:px-0 md:pt-0">
        <Link href="/customers" className="inline-flex min-h-12 items-center text-primary underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.75rem] leading-tight font-bold break-words">{customer.name}</h1>
        {customer.phone ? (
          <a href={`tel:${customer.phone}`} className="mt-1 inline-flex min-h-12 items-center gap-2 text-primary underline underline-offset-4">
            <Phone className="size-4" aria-hidden />
            <span dir="ltr">{customer.phone}</span>
          </a>
        ) : null}
        {canEditCustomer(session.profile.role) ? (
          <Link href={`/customers/${customer.id}/edit`} prefetch={false} className={`inline-flex min-h-12 items-center gap-2 text-primary underline underline-offset-4 ${customer.phone ? "ml-5" : ""}`}>
            <Pencil className="size-4" aria-hidden />
            {t("edit")}
          </Link>
        ) : null}
        {details?.notes ? <p className="mt-1 max-w-prose break-words whitespace-pre-line text-muted-foreground">{details.notes}</p> : null}
      </div>

      <dl className="mt-4 divide-y divide-border border-y">
        <div className="grid gap-1 px-4 py-4 md:px-2">
          <dt>{t("balance")}</dt>
          <dd className={`money text-[2.5rem] leading-none break-words ${owes ? "text-owed" : ""}`}>
            {formatBirr(customer.balance, locale)}
          </dd>
          <dd className="flex items-center gap-1.5 text-sm">
            {owes ? (
              customer.daysOwing !== null ? t("sinceDays", { days: customer.daysOwing }) : null
            ) : (
              <>
                <Check className="size-4 text-paid" aria-hidden />
                {t("settled")}
              </>
            )}
          </dd>
        </div>
        {grade ? (
          <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 md:px-2">
            <dt>{tg("title")}</dt>
            <dd>
              <GradeChip grade={grade} showNumbers={canSeeGradeNumbers(session.profile.role)} />
            </dd>
          </div>
        ) : null}
        <div className="flex items-baseline justify-between gap-3 px-4 py-3 md:px-2">
          <dt>{t("creditLimitLabel")}</dt>
          <dd className="money">{customer.creditLimit !== null ? formatBirr(customer.creditLimit, locale) : t("noLimit")}</dd>
        </div>
        {ceiling ? (
          <div className="grid gap-1 px-4 py-3 md:px-2">
            <dt className="sr-only">{tg("ceilingTitle")}</dt>
            <dd>
              <CeilingNote suggestion={ceiling} locale={locale} />
            </dd>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-2">
          <dt>{t("priceLabel")}</dt>
          <dd className="flex flex-wrap items-center justify-end gap-3">
            <span className={wholesaleBuyer ? "font-bold text-primary" : undefined}>{wholesaleBuyer ? t("priceWholesale") : t("priceRetail")}</span>
            {canSetWholesale(session.profile.role) ? <WholesaleBuyerToggle customerId={customer.id} on={wholesaleBuyer} /> : null}
          </dd>
        </div>
      </dl>

      {overLimit ? (
        <p role="status" className="mx-4 mt-3 flex items-start gap-2 rounded-md border border-owed p-3 text-owed md:mx-0">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {t("overLimit")}
        </p>
      ) : null}

      <div className="grid gap-3 px-4 pt-4 md:flex md:px-0">
        <Button asChild size="lg" variant={owes ? "outline" : "default"} className="w-full md:w-auto">
          <Link href={`/customers/${customer.id}/sell`}>{ts("give")}</Link>
        </Button>
        {owes ? (
          <Button asChild size="lg" className="w-full md:w-auto">
            <Link href={`/customers/${customer.id}/repay`}>{t("recordRepayment")}</Link>
          </Button>
        ) : null}
        {owes ? (
          <Button asChild size="lg" variant="outline" className="w-full md:w-auto">
            <Link href={`/customers/${customer.id}/promise`}>
              <Handshake aria-hidden />
              {tp("button")}
            </Link>
          </Button>
        ) : null}
        <Link href={`/customers/${customer.id}/buys`} prefetch={false} className="inline-flex min-h-12 w-fit items-center gap-2 text-primary underline underline-offset-4">
          <ShoppingBasket className="size-4" aria-hidden />
          {tb("link")}
        </Link>
        <Link href={`/proforma?shop=${customer.id}`} prefetch={false} className="inline-flex min-h-12 w-fit items-center gap-2 text-primary underline underline-offset-4">
          <FileText className="size-4" aria-hidden />
          {proformaStrings(locale).title}
        </Link>
      </div>

      {promises.length > 0 ? (
        <section className="mt-6">
          <h2 className="px-4 text-lg font-bold md:px-0">{tp("heading")}</h2>
          <ul className="mt-2 divide-y divide-border border-y">
            {promises.map((p) => (
              <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:px-2">
                <time dateTime={p.promisedOn} className="font-bold">
                  {formatEthiopianDate(p.promisedOn, locale)}
                </time>
                <PromiseBadge promise={p} label={tp(`state_${p.state}`, { days: p.daysLate })} />
                <span className="money text-sm text-muted-foreground">
                  {p.amount !== null
                    ? tp("promisedAmount", { amount: formatBirr(p.amount, locale) })
                    : tp("promisedAll", { amount: formatBirr(p.owedAtPromise, locale) })}
                </span>
                <span className="money text-sm whitespace-nowrap text-muted-foreground">
                  {tp("paidSince", { amount: formatBirr(p.paidSince, locale) })}
                </span>
                {p.note ? <span className="col-span-2 text-sm text-muted-foreground break-words">{p.note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* What is set once stays folded: selling and taking money come first. */}
      <details open={sp.sms === "saved"} className="group mt-6 border-y">
        <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 font-semibold md:px-2">
          <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          {t("messagesSettings")}
        </summary>
        <dl className="divide-y divide-border border-t">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 px-4 py-3 md:px-2">
          <dt className="break-words">
            <Link href="/sms" className="text-primary underline underline-offset-4">
              {tsms("customerLabel")}
            </Link>
          </dt>
          <dd className={`text-right ${sms.optedOut ? "text-muted-foreground" : ""}`}>
            {sms.optedOut ? tsms("customerOff") : customer.phone ? tsms(`lang_${sms.lang}`) : tsms("customerNoPhone")}
          </dd>
          {sp.sms === "saved" ? (
            <dd className="col-span-2 text-sm text-paid">
              <span role="status">{tsms("savedShop")}</span>
            </dd>
          ) : null}
          {canSetCustomerSms(session.profile.role) ? (
            <dd className="col-span-2">
              <CustomerSmsForm customerId={customer.id} optedOut={sms.optedOut} lang={sms.lang} />
            </dd>
          ) : null}
        </div>
        {canSetCustomerSms(session.profile.role) ? (
          <div className="grid grid-cols-2 items-baseline gap-3 px-4 py-3 md:px-2">
            <dt>{ttg("label")}</dt>
            <dd className={`text-right ${tgLinks.length === 0 ? "text-muted-foreground" : "font-bold text-money-in"}`}>
              {tgLinks.length === 0 ? ttg("notConnected") : ttg("connectedSince", { date: formatEthiopianDate(tgLinks[0].createdAt, locale) })}
            </dd>
            <dd className="col-span-2 text-sm text-muted-foreground">{ttg("why")}</dd>
            {tgLinks.map((l) => (
              <dd key={l.id} className="col-span-2">
                <TapForm action={disconnectCustomerTelegram}>
                  <input type="hidden" name="link" value={l.id} />
                  <input type="hidden" name="customer" value={customer.id} />
                  <Button type="submit" variant="outline" className="min-h-12">
                    {ttg("disconnect")}
                  </Button>
                </TapForm>
              </dd>
            ))}
            {tgLinks.length > 0 ? (
              <dd className="col-span-2">
                <CustomerStatementSend customerId={customer.id} />
              </dd>
            ) : null}
            <dd className="col-span-2">
              <CustomerTelegramInvite customerId={customer.id} shopName={customer.name} businessName={session.tenant.name} />
            </dd>
          </div>
        ) : null}
        </dl>
      </details>

      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 px-4 md:px-0">
          <h2 className="text-lg font-bold">{t("statement")}</h2>
          {statement.length > 0 ? (
            <a
              href={`/api/export/statement/${customer.id}`}
              download
              className="inline-flex min-h-12 items-center gap-1.5 text-sm text-primary underline underline-offset-4"
            >
              <Download className="size-4" aria-hidden />
              {t("downloadStatement")}
            </a>
          ) : null}
          {statement.length > 0 ? (
            <Link href={`/customers/${customer.id}/statement`} prefetch={false} className="inline-flex min-h-12 items-center gap-1.5 text-sm text-primary underline underline-offset-4">
              <Printer className="size-4" aria-hidden />
              {tst("open")}
            </Link>
          ) : null}
          {statement.length > 0 ? (
            <StatementShareButton
              text={statementShareText({ lang: sms.lang, business: session.tenant.name, shop: customer.name, balance: customer.balance, rows: real })}
            />
          ) : null}
        </div>
        {statement.length === 0 ? (
          <p className="px-4 py-4 md:px-0">{t("statementEmpty")}</p>
        ) : (
          <ul className="mt-2 divide-y divide-border border-y">
            {(showAll ? statement : statement.slice(0, STATEMENT_ROWS)).map((row) => {
              const mark = marks.get(row.id);
              const undone = mark?.kind === "voided" || mark?.kind === "correction";
              return (
                <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 px-4 py-3 md:px-2">
                  <span className={`flex items-center gap-1.5 font-bold ${undone ? "text-muted-foreground" : row.isDebt ? "text-owed" : "text-paid"}`}>
                    {row.isDebt ? <ArrowUpRight className="size-4 shrink-0" aria-hidden /> : <ArrowDownLeft className="size-4 shrink-0" aria-hidden />}
                    {undone ? words[mark.kind] : row.isReturn ? t("broughtBack") : row.isDebt ? t("debt") : t("repayment")}
                  </span>
                  <span className={`money text-right whitespace-nowrap ${undone ? "text-muted-foreground line-through" : ""}`}>{formatBirr(row.amount, locale)}</span>
                  <time dateTime={row.at} className="text-sm text-muted-foreground">
                    {formatEthiopianDate(row.at, locale)}
                  </time>
                  <span className="money text-right text-sm whitespace-nowrap text-muted-foreground">
                    {t("balanceAfter", { amount: formatBirr(row.balanceAfter, locale) })}
                  </span>
                  {row.isOpening ? (
                    <span className="col-span-2 text-sm text-muted-foreground">{t("openingBalance")}</span>
                  ) : mark?.kind === "correction" ? (
                    <span className="col-span-2 text-sm break-words text-muted-foreground">{[mark.reason, mark.by ? words.by(mark.by) : null].filter(Boolean).join(" · ")}</span>
                  ) : row.note && !row.isReturn ? (
                    <span className="col-span-2 text-sm text-muted-foreground">{row.note}</span>
                  ) : null}
                  {row.receipt ? (
                    <Link
                      href={`/customers/${customer.id}/${row.receipt.kind === "sale" ? "sales" : "payments"}/${row.receipt.id}`}
                      className="col-span-2 inline-flex min-h-12 items-center gap-1.5 justify-self-start text-sm text-primary underline underline-offset-4"
                    >
                      <Printer className="size-4" aria-hidden />
                      {tr("reprint")}
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {!showAll && statement.length > STATEMENT_ROWS ? (
          <Button asChild variant="outline" className="mx-4 mt-3 h-auto min-h-12 whitespace-normal md:mx-0">
            <Link href={`/customers/${customer.id}?all=1`} scroll={false}>
              {t("olderRows", { count: statement.length - STATEMENT_ROWS })}
            </Link>
          </Button>
        ) : null}
      </section>
    </div>
  );
}

function PromiseBadge({ promise, label }: { promise: PromiseDTO; label: string }) {
  switch (promise.state) {
    case "kept":
      return <StatusBadge tone="ok" icon={CalendarCheck}>{label}</StatusBadge>;
    case "broken":
      return <StatusBadge tone="urgent" icon={CalendarX}>{label}</StatusBadge>;
    case "due_today":
      return <StatusBadge tone="warn" icon={CalendarClock}>{label}</StatusBadge>;
    case "replaced":
      return <StatusBadge tone="neutral" icon={CalendarClock}>{label}</StatusBadge>;
    default:
      return <StatusBadge tone="sync" icon={CalendarClock}>{label}</StatusBadge>;
  }
}
