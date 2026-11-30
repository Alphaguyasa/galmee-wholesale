import { getTranslations, setRequestLocale } from "next-intl/server";
import { CustomerImportForm } from "@/components/customer-import-form";
import { listCustomerPhones } from "@/server/dal/customers";
import { getSession } from "@/server/dal/session";

export default async function ImportCustomersPage({ params }: PageProps<"/[locale]/customers/import">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [session, t] = await Promise.all([getSession(), getTranslations("Import")]);
  const allowed = session.profile.role === "owner" || session.profile.role === "manager";

  return (
    <section className="grid max-w-md min-w-0 gap-4 p-4 md:p-0">
      <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
      {allowed ? (
        <>
          <p>{t("intro")}</p>
          <p className="text-sm text-muted-foreground">{t("format")}</p>
          <CustomerImportForm existingPhones={await listCustomerPhones()} />
        </>
      ) : (
        <p>{t("errorRole")}</p>
      )}
    </section>
  );
}
