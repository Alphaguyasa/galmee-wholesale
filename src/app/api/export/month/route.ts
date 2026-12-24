import { getTranslations } from "next-intl/server";
import { routing, type AppLocale } from "@/i18n/routing";
import { addisDay, formatEthDay, formatEthMonth, monthPeriod, untilToday } from "@/lib/galmee/eth-calendar";
import { cashMoveSheet } from "@/lib/galmee/cash-moves";
import { monthWorkbook } from "@/lib/month-workbook";
import { monthsBack } from "@/lib/months-back";
import { buildXlsx } from "@/lib/xlsx";
import { listCashMoves } from "@/server/dal/cash-moves";
import { getMonthBook } from "@/server/dal/earnings";
import { checkExportAccess } from "@/server/dal/export";
import { hasRecentAuth } from "@/server/dal/reauth";
import { getSession } from "@/server/dal/session";

/** One Ethiopian month as an Excel file with the earnings (owner or manager, recent password). */
export async function GET(request: Request) {
  const access = await checkExportAccess();
  if (access === "logged_out") return new Response("Unauthorized", { status: 401 });
  if (access === "not_allowed") return new Response("Forbidden", { status: 403 });
  if (!(await hasRecentAuth())) return new Response("Password needed again", { status: 403 });

  const query = new URL(request.url).searchParams;
  const locale: AppLocale = routing.locales.find((l) => l === query.get("lang")) ?? routing.defaultLocale;
  const today = addisDay();
  const period = untilToday(monthPeriod(today, -monthsBack(query.get("back"))), today);

  const [{ tenant }, book, t, te, tk, tr] = await Promise.all([
    getSession(),
    getMonthBook(period, locale).catch(() => "failed" as const),
    getTranslations({ locale, namespace: "Workbook" }),
    getTranslations({ locale, namespace: "Earnings" }),
    getTranslations({ locale, namespace: "Items.kinds" }),
    getTranslations({ locale, namespace: "Reports" }),
  ]);
  if (book === "failed") return new Response("Export failed", { status: 500 });
  if (!book) return new Response(te("tooMany"), { status: 422, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const sheets = monthWorkbook({
    business: tenant.name,
    period: `${formatEthMonth(period.ethYear, period.ethMonth, locale)} (${period.fromDay} – ${period.toDay})`,
    sales: book.sales,
    repayments: book.repayments,
    returns: book.returns,
    profit: book.profit,
    ethiopian: (day) => formatEthDay(day, locale, false),
    itemName: (id) => book.items.get(id) ?? t("unnamed"),
    shopName: (id) => book.shops.get(id) ?? t("unnamed"),
    labels: {
      sheet: { summary: t("summary"), days: t("days"), items: t("items"), shops: t("shops") },
      business: t("business"), period: t("period"), amount: t("amount"), total: t("total"), date: t("date"), ethiopianDate: t("ethiopianDate"),
      sales: t("sales"), salesTotal: t("salesTotal"), paidAtSale: t("paidAtSale"), credit: t("credit"), repaid: t("repaid"), moneyIn: t("moneyIn"), broughtBack: t("broughtBack"), offDebt: t("offDebt"), givenBack: t("givenBack"),
      item: t("item"), shop: t("shop"), walkIn: tr("walkIn"), percent: t("percent"), returned: t("returned"),
      sold: te("sold"), cost: te("cost"), unknownCost: te("unknownCost"), earned: te("earned"), lostTotal: te("lostTotal"), explain: te("explain"),
      loss: { damaged: tk("damaged"), expired: tk("expired"), own_use: tk("own_use"), count: tk("count"), other: tk("other") },
    },
  });
  const moves = cashMoveSheet(await listCashMoves(period.fromDay, period.toDay), locale);
  return new Response(buildXlsx([...sheets, moves]).buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="galmee-wholesale-${period.fromDay}-to-${period.toDay}.xlsx"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
