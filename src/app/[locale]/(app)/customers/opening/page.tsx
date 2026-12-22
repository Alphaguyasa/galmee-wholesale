import { getTranslations, setRequestLocale } from "next-intl/server";
import { OpeningBalanceLoop } from "@/components/opening-balance-loop";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { canEnterOpening, openingBalancesReady } from "@/server/dal/opening";
import { getSession } from "@/server/dal/session";

export default async function OpeningBalancesPage({ params }: PageProps<"/[locale]/customers/opening">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [session, t] = await Promise.all([getSession(), getTranslations("Opening")]);
  const allowed = canEnterOpening(session.profile.role);
  const ready = allowed ? await openingBalancesReady() : false;

  return (
    <section className="grid max-w-md min-w-0 gap-5 p-4 md:p-0">
      <div className="grid gap-1">
        <Link href="/customers" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.375rem] leading-tight font-bold">{t("title")}</h1>
      </div>
      {!allowed ? (
        <p>{t("errorRole")}</p>
      ) : !ready ? (
        <p>{t("notReady")}</p>
      ) : (
        <>
          <p>{t("intro")}</p>
          <OpeningBalanceLoop locale={locale as AppLocale} />
          <p className="text-sm">
            <Link href="/customers/notebook" className="inline-block py-2 text-primary underline underline-offset-4">
              {t("notebookLink")}
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
