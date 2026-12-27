import { getTranslations, setRequestLocale } from "next-intl/server";
import { CalendarHeart, ChevronDown, ClipboardList, Coins, EyeOff, Hourglass, ListChecks, Percent, PackageMinus, PackagePlus, Plus, ReceiptText, Search, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { nextHolidayToPlan } from "@/lib/galmee/holiday-checklist";
import { HOLIDAY_NAMES } from "@/lib/galmee/holidays";
import { PLAN_DAYS } from "@/lib/holiday-list";
import { margin } from "@/lib/item-book";
import { formatBirr, formatQty } from "@/lib/money";
import { getItemBook } from "@/server/dal/item-book";
import { LIST_ROWS, listItems } from "@/server/dal/items";
import { getSession } from "@/server/dal/session";
import { mayUseSuppliers } from "@/server/dal/suppliers";
import { searchParam, uuidParam } from "@/server/validation";

export default async function ItemsPage({ params, searchParams }: PageProps<"/[locale]/items">) {
  const [{ locale: rawLocale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;

  const parsed = searchParam.safeParse(typeof sp.q === "string" ? sp.q : "");
  const query = parsed.success ? parsed.data : "";
  const receivedId = uuidParam.safeParse(sp.received);
  const removedId = uuidParam.safeParse(sp.removed);
  const pricedId = uuidParam.safeParse(sp.priced);

  const [t, tp, tr, tsup, th, items, session, supplierBook] = await Promise.all([
    getTranslations("Items"),
    getTranslations("PriceList"),
    getTranslations("Reorder"),
    getTranslations("Suppliers"),
    getTranslations("HolidayStock"),
    listItems(query, locale),
    getSession(),
    mayUseSuppliers(),
  ]);
  const canAdd = session.profile.role !== "staff";
  const feast = canAdd ? nextHolidayToPlan(addisDay(), PLAN_DAYS) : null;
  const tools = [
    ...(supplierBook ? [{ href: "/suppliers", label: tsup("title"), icon: Truck }] : []),
    { href: "/items/reorder", label: tr("link"), icon: ClipboardList },
    { href: "/items/price-list", label: tp("link"), icon: ReceiptText },
    ...(canAdd
      ? [
          { href: "/items/count", label: t("toolCount"), icon: ListChecks },
          { href: "/items/prices", label: t("toolPrices"), icon: Coins },
          { href: "/items/change-prices", label: t("toolChangePrices"), icon: Percent },
          { href: "/items/slow", label: t("toolSlow"), icon: Hourglass },
          { href: "/items/hidden", label: t("hiddenTitle"), icon: EyeOff },
        ]
      : []),
  ];
  const low = items.filter((i) => i.onHand <= i.reorderLevel).length;
  const received = receivedId.success ? items.find((i) => i.id === receivedId.data) : undefined;
  // What was just paid, when a price no longer covers it (or barely does). Costs are for owners and managers.
  const book = received && canAdd ? await getItemBook(received.id) : null;
  const tooLow =
    book && [book.price, book.wholesalePrice].some((p) => p !== null && (margin(p, book.latestCost)?.state ?? "ok") !== "ok") ? book.latestCost : null;
  const removed = removedId.success ? items.find((i) => i.id === removedId.data) : undefined;
  const priced = pricedId.success ? items.find((i) => i.id === pricedId.data) : undefined;

  return (
    <div className="pb-16 md:pb-0">
      <section className="bg-jerrycan px-4 py-5 text-on-jerrycan md:rounded-md">
        <h1 className="text-base font-bold">{t("title")}</h1>
        <p className="money mt-1 text-[2.5rem] leading-none">{formatQty(items.length)}</p>
        <p className="mt-2">{t("lowCount", { count: low })}</p>
      </section>

      {feast ? (
        <Link href="/items/holiday" prefetch={false} className="mx-4 mt-3 flex min-h-12 items-center gap-2 rounded-md border border-input bg-card px-3 py-2 text-sm font-semibold md:mx-0">
          <CalendarHeart className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0">{th("link", { holiday: HOLIDAY_NAMES[feast.holiday.code][locale] })}</span>
        </Link>
      ) : null}

      {received ? (
        <p role="status" className="mx-4 mt-4 rounded-md border border-primary bg-card px-3 py-2 md:mx-0">
          {t("received", { name: received.name, qty: formatQty(received.onHand), unit: received.unit })}
        </p>
      ) : null}
      {received && tooLow ? (
        <p className="mx-4 mt-2 rounded-md border border-warn bg-card px-3 py-2 md:mx-0">
          <span className="font-semibold text-warn">{t("priceTooLow", { cost: formatBirr(tooLow, locale) })}</span>{" "}
          <Link href="/items/prices" className="inline-flex min-h-6 items-center text-primary underline underline-offset-4">
            {t("priceTooLowLink")}
          </Link>
        </p>
      ) : null}
      {priced ? (
        <p role="status" className="mx-4 mt-4 rounded-md border border-primary bg-card px-3 py-2 md:mx-0">
          {priced.wholesalePrice !== null
            ? t("priced", { name: priced.name, price: formatBirr(priced.wholesalePrice, locale) })
            : t("pricedCleared", { name: priced.name })}
        </p>
      ) : null}
      {removed ? (
        <p role="status" className="mx-4 mt-4 rounded-md border border-primary bg-card px-3 py-2 md:mx-0">
          {t("removed", { name: removed.name, qty: formatQty(removed.onHand), unit: removed.unit })}
        </p>
      ) : null}

      <details className="group mx-4 mt-4 rounded-md border bg-card md:mx-0">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-3 font-bold focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
          {t("tools")}
          <ChevronDown className="size-5 shrink-0 group-open:rotate-180" aria-hidden />
        </summary>
        <ul className="grid border-t sm:grid-cols-2">
          {tools.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-12 items-center gap-3 px-3 py-2 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
                <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </details>

      <form method="get" role="search" className="relative px-4 pt-4 md:px-0">
        <label htmlFor="q" className="sr-only">
          {t("search")}
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-7 mt-2 size-5 -translate-y-1/2 text-muted-foreground md:left-3" aria-hidden />
        <Input id="q" name="q" type="search" defaultValue={query} placeholder={t("search")} autoComplete="off" className="h-12 bg-card pl-10 text-base" />
      </form>

      {items.length > LIST_ROWS ? <p className="px-4 pt-3 text-sm text-muted-foreground md:px-0">{t("firstRows", { shown: LIST_ROWS, count: items.length })}</p> : null}
      {items.length === 0 ? (
        <p className="px-4 py-8 md:px-0">{query ? t("noMatch", { query }) : t("empty")}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {items.slice(0, LIST_ROWS).map((i) => {
            const isLow = i.onHand <= i.reorderLevel;
            return (
              <li key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 md:px-2">
                <div className="grid min-w-0 gap-0.5">
                  <Link href={`/items/${i.id}`} prefetch={false} className="-my-1.5 inline-block break-words py-1.5 font-bold text-primary underline-offset-4 hover:underline">
                    {i.name}
                  </Link>
                  <span className={`money text-sm ${isLow ? "font-bold text-owed" : "text-muted-foreground"}`}>
                    {t("onHand", { qty: formatQty(i.onHand), unit: i.unit })}
                    {isLow ? ` · ${t("low")}` : ""}
                  </span>
                  <span className="text-sm break-words text-muted-foreground">{t("pricePer", { price: formatBirr(i.price, locale), unit: i.unit })}</span>
                  {canAdd ? (
                    <Link
                      href={`/items/${i.id}/wholesale`}
                      className="money inline-flex min-h-8 w-fit items-center text-sm text-primary underline underline-offset-4"
                    >
                      {i.wholesalePrice !== null ? t("wholesaleShort", { price: formatBirr(i.wholesalePrice, locale) }) : t("wholesaleSet")}
                      {/* The name keeps the link unique for screen readers; the visible words stay first (label in name). */}
                      <span className="sr-only">, {i.name}</span>
                    </Link>
                  ) : i.wholesalePrice !== null ? (
                    <span className="text-sm break-words text-muted-foreground">{t("wholesaleShort", { price: formatBirr(i.wholesalePrice, locale) })}</span>
                  ) : null}
                </div>
                {canAdd ? (
                  <div className="flex gap-2">
                    {i.onHand > 0 ? (
                      <Link
                        href={`/items/${i.id}/remove`}
                        aria-label={t("outFor", { name: i.name })}
                        title={t("outShort")}
                        className="inline-flex size-12 items-center justify-center rounded-md border border-input bg-card text-muted-foreground hover:bg-accent"
                      >
                        <PackageMinus className="size-5" aria-hidden />
                      </Link>
                    ) : null}
                    <Link
                      href={`/items/${i.id}/receive`}
                      aria-label={t("receiveFor", { name: i.name })}
                      className="inline-flex min-h-12 items-center gap-2 rounded-md border border-input bg-card px-3 font-bold text-primary hover:bg-accent"
                    >
                      <PackagePlus className="size-5" aria-hidden />
                      <span>{t("receiveShort")}</span>
                    </Link>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canAdd ? (
        <div className="fixed right-4 bottom-20 z-30 md:static md:mt-6 md:flex md:justify-end">
          <Button asChild size="lg" className="shadow-md md:shadow-none">
            <Link href="/items/new">
              <Plus aria-hidden />
              {t("add")}
            </Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
