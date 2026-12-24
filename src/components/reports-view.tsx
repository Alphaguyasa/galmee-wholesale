"use client";

import { useMemo } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useTranslations } from "next-intl";
import { ExportCsvButton } from "@/components/galmee/export-csv-button";
import { ReportScreen } from "@/components/galmee/report-screen";
import { SummaryPrintButton } from "@/components/galmee/summary-print-button";
import { createReportFetcher, ROW_CAP } from "@/lib/galmee/report";
import { readPages } from "@/lib/read-pages";
import { ageingRow, repaymentRow, returnRow, RETURNS_REPORT, runnerClient, saleRow, salesByItem, salesByShop, SOURCES, staffRow, WHOLESALE_REPORTS, type ItemInfo, type SoldLine, type SourceRunner } from "@/lib/reports";
import { takingsAfterReturns } from "@/lib/sale-return";
import { collectionsByStaff, readAllPages, type CollectionPayment } from "@/lib/staff-collections";
import { createClient } from "@/lib/supabase/client";

const fail = (message: string) => ({ data: null, error: { message } });

/** Reads up to `limit` rows page by page: one answer holds at most 1000, so "too many" would never be noticed. */
async function paged<T, R>(page: Parameters<typeof readPages<T>>[0], limit: number, row: (r: T) => R) {
  try {
    return { data: (await readPages(page, limit)).rows.map(row), error: null };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "report_failed");
  }
}
const PAGE = 1000;

type Returned = {
  id: string; customer_id: string | null; created_at: string; created_by: string; reason: string; total: number; off_debt: number; money_back: number; method: string | null;
  customers: { name: string } | null; wh_sale_return_lines: { item_id: string; qty: number; price: number }[];
};

/**
 * The reports screen: credit sales, repayments, the ageing snapshot and money taken in per
 * staff member over the Galmee period picker. Rows come straight from Supabase with the
 * user's session (RLS keeps them to this business); offline, the last loaded copy shows
 * with a "saved copy" badge. `onlyUserId` (staff) limits the staff report to their own line.
 */
export function ReportsView({
  lang,
  today,
  canExport,
  tenantName,
  onlyUserId,
}: {
  lang: string;
  today: string;
  canExport: boolean;
  tenantName: string;
  onlyUserId: string | null;
}) {
  const t = useTranslations("Reports");
  const tc = useTranslations("Cash");
  const fetcher = useMemo(() => {
    const supabase = createClient();
    /** What shops brought back in the period; throws when it cannot be read, so no total is silently wrong. */
    const returned = async (range: { from: string; to: string }): Promise<Returned[]> => {
      // Not in the generated types until the returns tables are on the live database.
      const { rows, capped } = await readPages<Returned>(
        async (from, to) => {
          const { data, error } = await (supabase as unknown as SupabaseClient)
            .from("wh_sale_returns")
            .select("id, customer_id, created_at, created_by, reason, total, off_debt, money_back, method, customers(name), wh_sale_return_lines(item_id, qty, price)")
            .gte("created_at", range.from)
            .lt("created_at", range.to)
            .order("created_at")
            .order("id")
            .range(from, to);
          return { data: data as unknown as Returned[] | null, error };
        },
        ROW_CAP * 5,
      );
      if (capped) throw new Error("too_many_rows");
      return rows;
    };
    const runners: Record<string, SourceRunner> = {
      [SOURCES.sales]: async (range, limit) => {
        if (!range) return fail("range_required");
        return paged(
          (from, to) =>
            supabase
              .from("sales")
              .select("id, created_at, total, paid, customers(name)")
              .gte("created_at", range.from)
              .lt("created_at", range.to)
              .order("created_at")
              .order("id")
              .range(from, to),
          limit,
          (r) => saleRow(r, t("walkIn")),
        );
      },
      [SOURCES.repayments]: async (range, limit) => {
        if (!range) return fail("range_required");
        // A repayment is a payment from a shop that is not part of a sale (same rule as the cash report).
        return paged(
          (from, to) =>
            supabase
              .from("payments")
              .select("id, created_at, amount, method, reference, customers(name)")
              .is("ref_table", null)
              .not("customer_id", "is", null)
              .gte("created_at", range.from)
              .lt("created_at", range.to)
              .order("created_at")
              .order("id")
              .range(from, to),
          limit,
          (r) => repaymentRow(r, (m) => (tc.has(`methods.${m}`) ? tc(`methods.${m}`) : m)),
        );
      },
      // The ageing view is "who owes right now": the period does not apply to it.
      [SOURCES.ageing]: async (_range, limit) => {
        return paged(
          (from, to) =>
            supabase
              .from("wh_customer_ageing")
              .select("customer_id, name, phone, total, days_0_30, days_31_60, days_over_60, oldest_days")
              .gt("total", 0)
              .order("total", { ascending: false })
              .order("customer_id")
              .range(from, to),
          Math.min(limit, ROW_CAP + 1),
          ageingRow,
        );
      },
      // Payments grouped by who recorded them (same split as the daily cash screen). Every
      // payment in the period is read, so no one's total is cut short.
      [SOURCES.staff]: async (range) => {
        if (!range) return fail("range_required");
        const res = await readAllPages<CollectionPayment>(
          async (from, to) => {
            let query = supabase
              .from("payments")
              .select("id, user_id, amount, method, ref_table, customer_id")
              .gte("created_at", range.from)
              .lt("created_at", range.to);
            if (onlyUserId) query = query.eq("user_id", onlyUserId);
            const { data, error } = await query.order("id").range(from, to);
            if (error) return fail(error.message);
            const rows = data.map((p) => ({ userId: p.user_id, amount: Number(p.amount), method: p.method, refTable: p.ref_table, customerId: p.customer_id }));
            return { data: rows, error: null };
          },
          PAGE,
          ROW_CAP * 5,
        );
        if (!res.data) return fail(res.error?.message ?? "staff_report_failed");
        const { data: people, error } = await supabase.from("profiles").select("user_id, full_name");
        if (error) return fail(error.message);
        const names = new Map(people.map((p) => [p.user_id, p.full_name]));
        const back = (await returned(range))
          .filter((r) => !onlyUserId || r.created_by === onlyUserId)
          .map((r) => ({ day: "", method: r.method, staffId: r.created_by, staffName: names.get(r.created_by) ?? "", count: 1, returned: Number(r.total), offDebt: Number(r.off_debt), moneyBack: Number(r.money_back) }));
        return { data: takingsAfterReturns(collectionsByStaff(res.data, names), back).map((r) => staffRow(r, tc("staffUnknown"))), error: null };
      },
      // Every sale of the period, summed per shop.
      [SOURCES.shops]: async (range) => {
        if (!range) return fail("range_required");
        const res = await readAllPages<{ customerId: string | null; name: string | null; total: number; paid: number }>(
          async (from, to) => {
            const { data, error } = await supabase
              .from("sales")
              .select("id, customer_id, total, paid, customers(name)")
              .gte("created_at", range.from)
              .lt("created_at", range.to)
              .order("id")
              .range(from, to);
            if (error) return fail(error.message);
            return { data: data.map((s) => ({ customerId: s.customer_id, name: s.customers?.name ?? null, total: Number(s.total), paid: Number(s.paid) })), error: null };
          },
          PAGE,
          ROW_CAP * 50,
        );
        if (!res.data) return fail(res.error?.message ?? "shops_report_failed");
        const back = (await returned(range)).map((r) => ({ customerId: r.customer_id, name: r.customers?.name ?? null, total: Number(r.total), offDebt: Number(r.off_debt) }));
        return { data: salesByShop(res.data, t("walkIn"), back), error: null };
      },
      // Every sale line of the period, summed per item (owners and managers only: it shows margins).
      [SOURCES.items]: async (range) => {
        if (!range) return fail("range_required");
        const res = await readAllPages<SoldLine>(
          async (from, to) => {
            const { data, error } = await supabase
              .from("sales")
              .select("id, sale_lines(item_id, qty, price)")
              .gte("created_at", range.from)
              .lt("created_at", range.to)
              .order("id")
              .range(from, to);
            if (error) return fail(error.message);
            return { data: data.flatMap((s) => s.sale_lines.map((l) => ({ itemId: l.item_id, qty: Number(l.qty), price: Number(l.price) }))), error: null };
          },
          PAGE,
          ROW_CAP * 50,
        );
        if (!res.data) return fail(res.error?.message ?? "items_report_failed");
        const back = (await returned(range)).flatMap((r) => r.wh_sale_return_lines.map((l) => ({ itemId: l.item_id, qty: Number(l.qty), price: Number(l.price) })));
        const ids = [...new Set([...res.data, ...back].map((l) => l.itemId))];
        const items = new Map<string, ItemInfo>();
        for (let i = 0; i < ids.length; i += 200) {
          const { data, error } = await supabase.from("items").select("id, name_en, name_am, name_om, unit, cost").in("id", ids.slice(i, i + 200));
          if (error) return fail(error.message);
          for (const r of data) {
            const name = (lang === "am" ? r.name_am : lang === "om" ? r.name_om : null) || r.name_en;
            items.set(r.id, { name, unit: r.unit, cost: Number(r.cost) });
          }
        }
        return { data: salesByItem(res.data, items, "?", back), error: null };
      },
      [SOURCES.returns]: async (range) => {
        if (!range) return fail("range_required");
        const rows = await returned(range);
        return {
          data: rows.map((r) => returnRow({ id: r.id, at: r.created_at, customer: r.customers?.name ?? t("walkIn"), reason: r.reason, total: r.total, offDebt: r.off_debt, moneyBack: r.money_back })),
          error: null,
        };
      },
    };
    return createReportFetcher(runnerClient(runners));
  }, [tc, t, onlyUserId, lang]);
  const all = [...WHOLESALE_REPORTS, RETURNS_REPORT];

  return (
    <ReportScreen
      business={tenantName}
      defs={onlyUserId ? all.filter((d) => d.key !== "items") : all}
      lang={lang}
      today={today}
      fetcher={fetcher}
      actions={({ def, period, rows }) => (
        <>
          {def.key === "ageing" ? <span className="self-center text-sm text-muted-foreground">{t("ageingNow")}</span> : null}
          {rows.length > 0 ? <SummaryPrintButton def={def} period={period} rows={rows} lang={lang} tenant={{ name: tenantName }} /> : null}
          {canExport ? <ExportCsvButton def={def} period={period} rows={rows} lang={lang} filenameBase="galmee-wholesale" /> : null}
        </>
      )}
    />
  );
}
