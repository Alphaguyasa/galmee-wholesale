import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CustomerForm } from "@/components/customer-form";
import { Link } from "@/i18n/navigation";
import { canEditCustomer } from "@/lib/customer-edit";
import { getCustomerDetails } from "@/server/dal/customers";
import { getSession, redirectTo } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** Correct a customer's name or phone, or change the credit limit and the note (owner and managers). */
export default async function EditCustomerPage({ params }: PageProps<"/[locale]/customers/[id]/edit">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!uuidParam.safeParse(id).success) notFound();
  const [t, session, customer] = await Promise.all([getTranslations("Customers"), getSession(), getCustomerDetails(id)]);
  if (!customer) notFound();
  if (!canEditCustomer(session.profile.role)) return redirectTo(`/customers/${customer.id}`);
  return (
    <section className="grid max-w-md gap-5 p-4 md:p-0">
      <div className="grid gap-1">
        <Link href={`/customers/${customer.id}`} className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
          {customer.name}
        </Link>
        <h1 className="text-[1.375rem] font-bold">{t("editTitle")}</h1>
      </div>
      <CustomerForm customer={customer} />
    </section>
  );
}
