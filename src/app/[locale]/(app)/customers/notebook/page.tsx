import { getTranslations, setRequestLocale } from "next-intl/server";
import { NotebookImport } from "@/components/notebook-import";
import { Link } from "@/i18n/navigation";
import { canImport } from "@/lib/galmee/notebook-import";
import { listWaitingNotebookPages } from "@/server/dal/notebook";
import { getSession } from "@/server/dal/session";

/** Reading a page can take up to a minute. */
export const maxDuration = 90;

export default async function NotebookImportPage({ params }: PageProps<"/[locale]/customers/notebook">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [session, t] = await Promise.all([getSession(), getTranslations("Notebook")]);
  const allowed = canImport(session.profile.role);
  const waiting = allowed ? await listWaitingNotebookPages() : [];

  return (
    <section className="grid max-w-3xl min-w-0 gap-5 p-4 md:p-0">
      <div className="grid gap-1">
        <Link href="/customers" className="-my-3 w-fit py-3 text-sm underline underline-offset-4">
          {t("back")}
        </Link>
        <h1 className="text-[1.375rem] leading-tight font-bold">{t("title")}</h1>
        {allowed ? <p>{t("intro")}</p> : null}
      </div>
      {allowed ? (
        <NotebookImport lang={locale} role={session.profile.role} tenantId={session.tenant.id} waiting={waiting} />
      ) : (
        <p>{t("errorRole")}</p>
      )}
    </section>
  );
}
