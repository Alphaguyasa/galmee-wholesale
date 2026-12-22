import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr, formatQty } from "@/lib/money";
import { getCustomer } from "@/server/dal/customers";
import { getShopHabits, type ShopHabitsDTO } from "@/server/dal/shop-habits";
import { uuidParam } from "@/server/validation";

const SHOWN = 15;

/** What one shop buys: how often it comes, its main items, and what it has stopped taking. */
export default async function BuysPage({ params }: PageProps<"/[locale]/customers/[id]/buys">) {
  const { locale: rawLocale, id } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success) notFound();

  const [t, customer, habits] = await Promise.all([getTranslations("Buys"), getCustomer(id), getShopHabits(id, locale)]);
  if (!customer) notFound();

  return (
    <section className="grid max-w-2xl grid-cols-1 gap-5 p-4 md:p-0">
      <div className="grid gap-1">
        <Link href={`/customers/${customer.id}`} className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
          {customer.name}
        </Link>
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("period")}</p>
      </div>

      {habits === null ? (
        <p role="status">{t("tooMany")}</p>
      ) : habits.lastDay === null ? (
        <p role="status">{t("none")}</p>
      ) : (
        <>
          <dl className="divide-y rounded-md border bg-card">
            <Line label={t("bought")} value={formatBirr(habits.value, locale)} />
            <Line label={t("days")} value={String(habits.buys)} />
            {habits.every !== null ? <Line label={t("everyLabel")} value={t("every", { days: habits.every })} /> : null}
            <Line label={t("last")} value={`${formatEthiopianDate(habits.lastDay, locale)} · ${t("ago", { days: habits.daysSince ?? 0 })}`} />
          </dl>
          <Items id="stopped" title={t("stopped")} hint={t("stoppedHint")} rows={habits.stopped} locale={locale} detail={(i) => t("stoppedLine", { days: i.daysSince, every: i.every ?? 0 })} />
          <Items
            id="most"
            title={t("most")}
            rows={habits.items.slice(0, SHOWN)}
            locale={locale}
            detail={(i) => `${t("times", { count: i.times })} · ${t("usual", { qty: formatQty(i.usualQty), unit: i.unit })} · ${t("ago", { days: i.daysSince })}`}
          />
        </>
      )}
    </section>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 p-3">
      <dt>{label}</dt>
      <dd className="money font-bold">{value}</dd>
    </div>
  );
}

type Row = ShopHabitsDTO["items"][number];

function Items({ id, title, hint, rows, locale, detail }: { id: string; title: string; hint?: string; rows: Row[]; locale: AppLocale; detail: (row: Row) => string }) {
  if (rows.length === 0) return null;
  return (
    <section className="grid gap-2" aria-labelledby={id}>
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      <ul className="divide-y rounded-md border bg-card">
        {rows.map((r) => (
          <li key={r.itemId} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5 p-3">
            <span className="font-bold break-words">{r.name}</span>
            <span className="money font-bold">{formatBirr(r.value, locale)}</span>
            <span className="col-span-2 text-sm text-muted-foreground">{detail(r)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
