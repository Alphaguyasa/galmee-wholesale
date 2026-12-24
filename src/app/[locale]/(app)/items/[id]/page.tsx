import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EyeOff, PackageMinus, PackagePlus, Pencil } from "lucide-react";
import { CorrectCount } from "@/components/correct-count";
import { StatusBadge } from "@/components/galmee/status-badge";
import { ItemVisibility } from "@/components/item-visibility";
import { MarginLine } from "@/components/margin-line";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisTime } from "@/lib/csv";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr, formatQty } from "@/lib/money";
import { getItemBook, listItemMovements, listPriceChanges, MOVEMENT_LIMIT } from "@/server/dal/item-book";
import { getItemPacks } from "@/server/dal/packs";
import { saleHref } from "@/server/dal/sales";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

export default async function ItemPage({ params }: PageProps<"/[locale]/items/[id]">) {
  const { locale: rawLocale, id } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success) notFound();
  const [{ profile }, item, movements, prices, t, tCashSale, packs, tk] = await Promise.all([
    getSession(),
    getItemBook(id),
    listItemMovements(id),
    listPriceChanges(id),
    getTranslations("Items"),
    getTranslations("CashSale"),
    getItemPacks(id, locale),
    getTranslations("Packs"),
  ]);
  if (!item) notFound();

  const canManage = profile.role !== "staff";
  const name = (locale === "am" ? item.nameAm : locale === "om" ? item.nameOm : null) || item.nameEn;
  const when = (iso: string) => `${formatEthiopianDate(iso, locale)} · ${addisTime(iso)}`;
  const low = item.onHand <= item.reorderLevel;

  return (
    <div className="grid max-w-2xl gap-5 p-4 md:p-0">
      <div className="grid gap-2">
        <Link href="/items" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.375rem] font-bold break-words">{name}</h1>
        {name !== item.nameEn ? (
          <p lang="en" className="text-muted-foreground">
            {item.nameEn}
          </p>
        ) : null}
        {item.active ? null : (
          <StatusBadge tone="neutral" icon={EyeOff} className="justify-self-start">
            {t("hiddenBadge")}
          </StatusBadge>
        )}
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            {item.active ? (
              <Button asChild size="lg">
                <Link href={`/items/${item.id}/receive`}>
                  <PackagePlus aria-hidden />
                  {t("receiveShort")}
                </Link>
              </Button>
            ) : null}
            <Button asChild size="lg" variant="outline">
              <Link href={`/items/${item.id}/edit`}>
                <Pencil aria-hidden />
                {t("edit")}
              </Link>
            </Button>
            {item.onHand > 0 ? (
              <Button asChild size="lg" variant="outline">
                <Link href={`/items/${item.id}/remove`}>
                  <PackageMinus aria-hidden />
                  {t("outShort")}
                </Link>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <dl className="divide-y rounded-md border bg-card">
        <div className="flex items-start justify-between gap-3 p-3">
          <dt>{t("inStock")}</dt>
          <dd className="grid justify-items-end gap-0.5 text-right">
            <span className={`money text-lg font-bold ${low ? "text-owed" : ""}`}>
              {formatQty(item.onHand)} {item.unit}
            </span>
            <span className="money text-sm text-muted-foreground">{t("warnAt", { level: formatQty(item.reorderLevel) })}</span>
          </dd>
        </div>
        <div className="flex items-start justify-between gap-3 p-3">
          <dt>{t("priceShort")}</dt>
          <dd className="grid justify-items-end gap-0.5 text-right">
            <span className="money text-lg font-bold">{formatBirr(item.price, locale)}</span>
            {canManage ? <MarginLine price={item.price} cost={item.latestCost} /> : null}
          </dd>
        </div>
        <div className="flex items-start justify-between gap-3 p-3">
          <dt>{t("wholesaleLabel")}</dt>
          <dd className="grid justify-items-end gap-0.5 text-right">
            {item.wholesalePrice !== null ? (
              <>
                <span className="money text-lg font-bold">{formatBirr(item.wholesalePrice, locale)}</span>
                {canManage ? <MarginLine price={item.wholesalePrice} cost={item.latestCost} /> : null}
                {item.wholesalePrice > item.price ? <span className="text-sm font-semibold text-warn">{t("wholesaleAbove")}</span> : null}
              </>
            ) : (
              <span className="text-muted-foreground">{t("wholesaleNone")}</span>
            )}
            {canManage ? (
              <Link href={`/items/${item.id}/wholesale`} className="inline-flex min-h-8 items-center text-sm text-primary underline underline-offset-4">
                {t("wholesaleChange")}
              </Link>
            ) : null}
          </dd>
        </div>
        {packs && (packs.opensInto || packs.comesFrom.length > 0 || canManage) ? (
          <div className="flex items-start justify-between gap-3 p-3">
            <dt>{tk("title")}</dt>
            <dd className="grid min-w-0 justify-items-end gap-0.5 text-right">
              {packs.opensInto ? <span className="money break-words">{tk("rule", { unit: item.unit, qty: formatQty(packs.opensInto.units), loose: packs.opensInto.name })}</span> : null}
              {packs.opensInto || canManage ? (
                <Link href={`/items/${item.id}/pack`} prefetch={false} className="inline-flex min-h-8 items-center text-sm text-primary underline underline-offset-4">
                  {packs.opensInto ? tk("openLink") : tk("setLink")}
                </Link>
              ) : null}
              {packs.comesFrom.map((p) => (
                <Link key={p.id} href={`/items/${p.id}/pack`} prefetch={false} className="money inline-flex min-h-8 items-center text-sm break-words text-primary underline underline-offset-4">
                  {tk("comesFrom", { name: p.name, qty: formatQty(p.units) })}
                </Link>
              ))}
            </dd>
          </div>
        ) : null}
        {canManage ? (
          <div className="flex items-start justify-between gap-3 p-3">
            <dt>{t("latestCost")}</dt>
            <dd className="money font-bold">{formatBirr(item.latestCost, locale)}</dd>
          </div>
        ) : null}
      </dl>

      <section className="grid gap-2" aria-labelledby="deliveries">
        <h2 id="deliveries" className="text-lg font-bold">
          {t("deliveries")}
        </h2>
        {item.batches.length === 0 ? (
          <p className="text-muted-foreground">{t("deliveriesNone")}</p>
        ) : (
          <>
            {item.batches.length > 1 ? <p className="text-sm text-muted-foreground">{t("deliveriesHint")}</p> : null}
            <ul className="divide-y rounded-md border bg-card">
              {item.batches.map((b) => {
                const received = t("receivedOn", { date: formatEthiopianDate(b.receivedAt, locale) });
                return (
                  <li key={b.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                    <div className="grid min-w-0 gap-0.5">
                      <p className="money font-bold">
                        {formatQty(b.qty)} {item.unit}
                      </p>
                      <p className="money text-sm text-muted-foreground">{received}</p>
                      {b.batchNo ? <p className="money text-sm break-all text-muted-foreground">{b.batchNo}</p> : null}
                      {canManage ? <p className="money text-sm text-muted-foreground">{t("costEach", { cost: formatBirr(b.cost, locale) })}</p> : null}
                    </div>
                    {canManage ? (
                      <CorrectCount itemId={item.id} batchId={b.id} qty={b.qty} unit={item.unit} label={b.batchNo ? `${received} · ${b.batchNo}` : received} />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section className="grid gap-2" aria-labelledby="history">
        <h2 id="history" className="text-lg font-bold">
          {t("history")}
        </h2>
        {movements.length === 0 ? (
          <p className="text-muted-foreground">{t("historyNone")}</p>
        ) : (
          <>
            {movements.length === MOVEMENT_LIMIT ? <p className="text-sm text-muted-foreground">{t("historyLast", { count: MOVEMENT_LIMIT })}</p> : null}
            <ul className="divide-y rounded-md border bg-card">
              {movements.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-3 p-3">
                  <div className="grid min-w-0 gap-0.5">
                    <p className="font-bold break-words">{t(`kinds.${m.kind}`)}</p>
                    {m.sale ? (
                      <Link
                        href={saleHref(m.sale.customerId, m.sale.id)}
                        prefetch={false}
                        className="inline-flex min-h-8 w-fit items-center break-words text-primary underline underline-offset-4"
                      >
                        {m.sale.customerId ? m.sale.customerName : tCashSale("title")}
                      </Link>
                    ) : null}
                    <p className="money text-sm text-muted-foreground">{when(m.at)}</p>
                    {m.by ? <p className="text-sm text-muted-foreground">{m.by}</p> : null}
                  </div>
                  <p className="money shrink-0 font-bold">
                    {m.change > 0 ? "+" : "−"}
                    {formatQty(Math.abs(m.change))}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {prices.length > 0 ? (
        <section className="grid gap-2" aria-labelledby="price-history">
          <h2 id="price-history" className="text-lg font-bold">
            {t("priceHistory")}
          </h2>
          <ul className="divide-y rounded-md border bg-card">
            {prices.map((p) => (
              <li key={p.at} className="grid gap-0.5 p-3">
                <p className="money font-bold">{t("priceFromTo", { from: formatBirr(p.from, locale), to: formatBirr(p.to, locale) })}</p>
                <p className="money text-sm text-muted-foreground">{when(p.at)}</p>
                {p.by ? <p className="text-sm text-muted-foreground">{p.by}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {canManage ? <ItemVisibility itemId={item.id} active={item.active} hasStock={item.onHand > 0} /> : null}
    </div>
  );
}
