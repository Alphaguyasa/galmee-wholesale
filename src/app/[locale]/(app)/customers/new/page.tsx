import { getTranslations } from "next-intl/server";
import { createCustomer } from "@/actions/customers";
import { AuthForm } from "@/components/auth-form";
import { Link } from "@/i18n/navigation";
import { getSession } from "@/server/dal/session";

export default async function NewCustomerPage() {
  const [t, ti, tn, to, session] = await Promise.all([
    getTranslations("Customers"),
    getTranslations("Import"),
    getTranslations("Notebook"),
    getTranslations("Opening"),
    getSession(),
  ]);
  const canImport = session.profile.role === "owner" || session.profile.role === "manager";
  return (
    <section className="grid max-w-md gap-5 p-4 md:p-0">
      <h1 className="text-[1.375rem] font-bold">{t("addTitle")}</h1>
      <AuthForm
        namespace="Customers"
        action={createCustomer}
        submitLabel={t("save")}
        fields={[
          { name: "name", label: t("name"), autoComplete: "off" },
          { name: "phone", label: t("phone"), type: "tel", inputMode: "tel", autoComplete: "off", required: false },
          { name: "creditLimit", label: t("creditLimit"), inputMode: "decimal", autoComplete: "off", hint: t("creditLimitHint"), required: false },
        ]}
      />
      {canImport ? (
        <ul className="grid gap-1 text-sm">
          <li>
            <Link href="/customers/import" className="inline-block py-2 text-primary underline underline-offset-4">
              {ti("link")}
            </Link>
          </li>
          <li>
            <Link href="/customers/notebook" className="inline-block py-2 text-primary underline underline-offset-4">
              {tn("link")}
            </Link>
          </li>
          <li>
            <Link href="/customers/opening" className="inline-block py-2 text-primary underline underline-offset-4">
              {to("link")}
            </Link>
          </li>
        </ul>
      ) : null}
    </section>
  );
}
