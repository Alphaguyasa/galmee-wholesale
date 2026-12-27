import { getTranslations, setRequestLocale } from "next-intl/server";
import { HandCoins, Plus, Search, Truck, Users } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { ListRow, ListSheet } from "@/components/galmee/list-row";
import { OwedBar } from "@/components/owed-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatBirr } from "@/lib/money";
import { LIST_ROWS, getOwedSummary, listCustomers } from "@/server/dal/customers";
import { searchParam } from "@/server/validation";
import { countGrades, filterByGrade, GRADES, parseGrade } from "@/lib/grade";
import { listGrades } from "@/server/dal/grades";
import { addisToday, shiftIsoDay } from "@/lib/daily-cash";
import { dueCounts, SOON_DAYS } from "@/lib/supplier-book";
import { listSuppliers } from "@/server/dal/suppliers";
import { cn } from "@/lib/utils";
import { ThemeSetting } from "@/components/galmee/theme-setting";

export default async function CustomersPage({ params, searchParams }: PageProps<"/[locale]/customers">) {
  const [{ locale: rawLocale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;

  const parsed = searchParam.safeParse(typeof sp.q === "string" ? sp.q : "");
  const query = parsed.success ? parsed.data : "";

  const [t, tg, tSale, allCustomers, summary, grades, suppliers, tSup] = await Promise.all([
    getTranslations("Customers"),
    getTranslations("Grade"),
    getTranslations("CashSale"),
    listCustomers(query),
    getOwedSummary(),
    listGrades(),
    // This line is only a reminder here: the credit list opens even when it cannot be read.
    listSuppliers().catch(() => null),
    getTranslations("Suppliers"),
  ]);
  const today = addisToday();
  const due = dueCounts(suppliers ?? [], today, shiftIsoDay(today, SOON_DAYS));
  const grade = grades.size > 0 ? parseGrade(sp.grade) : null;
  const customers = filterByGrade(allCustomers, grades, grade);
  const counts = countGrades(grades);
  const gradeHref = (g: string | null) => {
    const qs = new URLSearchParams();
    if (query) qs.set("q", query);
    if (g) qs.set("grade", g);
    const s = qs.toString();
    return s ? `/customers?${s}` : "/customers";
  };
  const biggest = customers.reduce((m, c) => Math.max(m, c.balance), 0);

  return (
    <div className="pb-16 md:pb-0">
      <section className="bg-jerrycan px-4 py-5 text-on-jerrycan md:rounded-md">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("totalOwed")}</h1>
        <p className="money mt-1 text-[2.5rem] leading-none break-words">{formatBirr(summary.totalOwed, locale)}</p>
        <p className="mt-2">{t("debtors", { count: summary.debtors })}</p>
      </section>

      <form method="get" role="search" className="relative px-4 pt-4 md:px-0">
        <label htmlFor="q" className="sr-only">
          {t("search")}
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-7 mt-2 size-5 -translate-y-1/2 text-muted-foreground md:left-3" aria-hidden />
        <Input
          id="q"
          name="q"
          type="search"
          defaultValue={query}
          placeholder={t("search")}
          autoComplete="off"
          className="h-12 bg-card pl-10 text-base"
        />
      </form>

      {due.late + due.soon > 0 ? (
        <Link href="/suppliers" prefetch={false} className={cn("mx-4 mt-3 flex min-h-12 items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold md:mx-0", due.late > 0 ? "border-owed text-owed" : "border-input bg-card")}>
          <Truck className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0">
            {[due.late > 0 ? tSup("homeLate", { count: due.late }) : null, due.soon > 0 ? tSup("homeSoon", { count: due.soon }) : null].filter(Boolean).join(" · ")}
          </span>
        </Link>
      ) : null}

      <div className="px-4 pt-3 md:px-0">
        <Button asChild variant="outline" className="h-auto min-h-12 whitespace-normal">
          <Link href="/cash/sell">
            <HandCoins aria-hidden />
            {tSale("title")}
          </Link>
        </Button>
      </div>

      {grades.size > 0 ? (
        <nav aria-label={tg("filterLabel")} className="flex gap-2 overflow-x-auto px-4 pt-3 md:px-0">
          {[null, ...GRADES].map((g) => (
            <Link
              key={g ?? "all"}
              href={gradeHref(g)}
              aria-current={grade === g ? "page" : undefined}
              className={cn(
                "inline-flex min-h-12 shrink-0 items-center rounded-md border px-3 text-sm font-semibold whitespace-nowrap",
                grade === g ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card",
              )}
            >
              {g === null ? tg("filterAll") : tg("filterOne", { grade: g === "N" ? tg("new") : g, count: counts[g] })}
            </Link>
          ))}
        </nav>
      ) : null}

      {customers.length > LIST_ROWS ? <p className="px-4 pt-3 text-sm text-muted-foreground md:px-0">{t("firstRows", { shown: LIST_ROWS, count: customers.length })}</p> : null}
      {customers.length === 0 ? (
        <EmptyState
          icon={Users}
          className="mx-4 mt-4 md:mx-0"
          message={grade ? tg("filterEmpty") : query ? t("noMatch", { query }) : t("empty")}
          action={
            query || grade ? null : (
              <Button asChild>
                <Link href="/customers/new">{t("add")}</Link>
              </Button>
            )
          }
        />
      ) : (
        <ListSheet className="mx-4 mt-4 md:mx-0">
          {customers.slice(0, LIST_ROWS).map((c) => (
            <ListRow
              key={c.id}
              href={`/${locale}/customers/${c.id}`}
              className="hover:bg-band"
              title={c.name}
              sub={
                <>
                  <span className="truncate">
                    {grades.has(c.id) ? (
                      <span className="font-semibold">{tg("rowGrade", { grade: grades.get(c.id) === "N" ? tg("new") : grades.get(c.id)! })} · </span>
                    ) : null}
                    {c.balance > 0 && c.daysOwing !== null ? t("sinceDays", { days: c.daysOwing }) : c.phone ?? t("settled")}
                  </span>
                  <OwedBar value={c.balance} max={biggest} className="mt-1.5" />
                </>
              }
              right={
                <span className={`money whitespace-nowrap ${c.balance > 0 ? "text-owed" : ""}`}>
                  {formatBirr(c.balance, locale)}
                </span>
              }
            />
          ))}
        </ListSheet>
      )}

      <div className="fixed right-4 bottom-20 z-30 md:static md:mt-6 md:flex md:justify-end">
        <Button asChild size="lg" className="shadow-md md:shadow-none">
          <Link href="/customers/new">
            <Plus aria-hidden />
            {t("add")}
          </Link>
        </Button>
      </div>
      {/* On a phone the header has no room: the screen theme sits at the end of the customer list, the first screen (the side bar has it on wide screens). */}
      <ThemeSetting className="px-4 md:hidden" />
    </div>
  );
}
