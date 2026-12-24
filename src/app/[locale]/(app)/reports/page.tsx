import { getTranslations, setRequestLocale } from "next-intl/server";
import { TrendingUp, Truck, UserX, Wallet } from "lucide-react";
import { ReportsView } from "@/components/reports-view";
import { Link } from "@/i18n/navigation";
import { addisDay } from "@/lib/galmee/eth-calendar";
import { getSession } from "@/server/dal/session";

export default async function ReportsPage({ params }: PageProps<"/[locale]/reports">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [t, tl, tb, tw, session] = await Promise.all([getTranslations("Reports"), getTranslations("Loadout"), getTranslations("Buys"), getTranslations("Worth"), getSession()]);
  const canExport = session.profile.role === "owner" || session.profile.role === "manager";

  return (
    <div className="grid grid-cols-1 gap-4 px-4 pt-4 pb-6 md:px-0 md:pt-0">
      <div className="grid gap-1 print:hidden">
        <h1 className="text-[1.5625rem] leading-tight font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Link
          href="/loadout"
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-md border px-4 text-sm font-semibold hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Truck className="size-4" aria-hidden />
          {tl("link")}
        </Link>
        <Link
          href="/customers/quiet"
          prefetch={false}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-md border px-4 text-sm font-semibold hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <UserX className="size-4" aria-hidden />
          {tb("quietTitle")}
        </Link>
        {canExport ? (
          <Link
            href="/reports/earnings"
            prefetch={false}
            className="inline-flex min-h-11 w-fit items-center gap-2 rounded-md border px-4 text-sm font-semibold hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <TrendingUp className="size-4" aria-hidden />
            {t("earningsLink")}
          </Link>
        ) : null}
        {canExport ? (
          <Link
            href="/reports/worth"
            prefetch={false}
            className="inline-flex min-h-11 w-fit items-center gap-2 rounded-md border px-4 text-sm font-semibold hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Wallet className="size-4" aria-hidden />
            {tw("title")}
          </Link>
        ) : null}
      </div>
      <ReportsView
        lang={locale}
        today={addisDay()}
        canExport={canExport}
        tenantName={session.tenant.name}
        onlyUserId={canExport ? null : session.userId}
      />
    </div>
  );
}
