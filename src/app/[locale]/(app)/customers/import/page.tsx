import { getTranslations, setRequestLocale } from "next-intl/server";
import { CustomerImportForm } from "@/components/customer-import-form";
import { Link } from "@/i18n/navigation";
import { listCustomerPhones } from "@/server/dal/customers";
import { getSession } from "@/server/dal/session";

export default async function ImportCustomersPage({ params }: PageProps<"/[locale]/customers/import">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [session, t, tn] = await Promise.all([getSession(), getTranslations("Import"), getTranslations("Notebook")]);
  const allowed = session.profile.role === "owner" || session.profile.role === "manager";

  return (
    <section className="grid max-w-md min-w-0 gap-4 p-4 md:p-0">
      <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
      {allowed ? (
        <>
          <p>{t("intro")}</p>
          <p className="text-sm text-muted-foreground">{t("format")}</p>
          <CustomerImportForm existingPhones={await listCustomerPhones()} />
          <p className="text-sm">
            <Link href="/customers/notebook" className="inline-block py-2 text-primary underline underline-offset-4">
              {tn("link")}
            </Link>
          </p>
        </>
      ) : (
        <p>{t("errorRole")}</p>
      )}
    </section>
  );
}
