import { getTranslations, setRequestLocale } from "next-intl/server";
import { ItemImportForm } from "@/components/item-import-form";
import { Link } from "@/i18n/navigation";
import { listItemNames } from "@/server/dal/items";
import { getSession } from "@/server/dal/session";

export default async function ImportItemsPage({ params }: PageProps<"/[locale]/items/import">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [session, t, ti] = await Promise.all([getSession(), getTranslations("ItemImport"), getTranslations("Items")]);
  const allowed = session.profile.role === "owner" || session.profile.role === "manager";

  return (
    <section className="grid max-w-md min-w-0 gap-4 p-4 md:p-0">
      <Link href="/items" className="inline-flex min-h-12 items-center text-primary underline underline-offset-4">
        {ti("back")}
      </Link>
      <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
      {allowed ? (
        <>
          <p>{t("intro")}</p>
          <p className="text-sm text-muted-foreground">{t("format")}</p>
          <ItemImportForm existingNames={await listItemNames()} />
        </>
      ) : (
        <p>{t("errorRole")}</p>
      )}
    </section>
  );
}
