import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SupplierForm } from "@/components/supplier-forms";
import { Link } from "@/i18n/navigation";
import { listSuppliers } from "@/server/dal/suppliers";

export default async function NewSupplierPage({ params }: PageProps<"/[locale]/suppliers/new">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, all] = await Promise.all([getTranslations("Suppliers"), listSuppliers()]);
  if (!all) notFound();
  return (
    <section className="grid max-w-md gap-4 p-4 md:p-0">
      <Link href="/suppliers" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {t("title")}
      </Link>
      <h1 className="text-[1.375rem] font-bold">{t("add")}</h1>
      <SupplierForm />
    </section>
  );
}
