import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ItemForm } from "@/components/item-form";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { getItemBook } from "@/server/dal/item-book";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

export default async function EditItemPage({ params }: PageProps<"/[locale]/items/[id]/edit">) {
  const { locale: rawLocale, id } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success) notFound();
  const [t, item, session] = await Promise.all([getTranslations("Items"), getItemBook(id), getSession()]);
  if (!item) notFound();
  if (session.profile.role === "staff") redirect({ href: `/items/${id}`, locale });

  return (
    <section className="grid max-w-md gap-4 p-4 md:p-0">
      <Link href={`/items/${id}`} className="inline-flex min-h-12 items-center break-words text-primary underline underline-offset-4">
        {(locale === "am" ? item.nameAm : locale === "om" ? item.nameOm : null) || item.nameEn}
      </Link>
      <h1 className="text-[1.375rem] font-bold">{t("editTitle")}</h1>
      <ItemForm
        item={{
          id: item.id,
          nameEn: item.nameEn,
          nameAm: item.nameAm ?? "",
          nameOm: item.nameOm ?? "",
          unit: item.unit,
          price: item.price,
          cost: item.cost,
          reorderLevel: item.reorderLevel,
          unitLocked: item.onHand > 0,
        }}
      />
    </section>
  );
}
