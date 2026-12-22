import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { listHiddenItems } from "@/server/dal/item-book";
import { getSession } from "@/server/dal/session";

export default async function HiddenItemsPage({ params }: PageProps<"/[locale]/items/hidden">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, session] = await Promise.all([getTranslations("Items"), getSession()]);
  if (session.profile.role === "staff") redirect({ href: "/items", locale });
  const items = await listHiddenItems();

  return (
    <section className="grid max-w-md gap-4 p-4 md:p-0">
      <Link href="/items" className="inline-flex min-h-12 items-center text-primary underline underline-offset-4">
        {t("back")}
      </Link>
      <h1 className="text-[1.375rem] font-bold">{t("hiddenTitle")}</h1>
      <p className="text-muted-foreground">{t(items.length === 0 ? "hiddenNone" : "hiddenHint")}</p>
      {items.length > 0 ? (
        <ul className="divide-y rounded-md border bg-card">
          {items.map((i) => (
            <li key={i.id}>
              <Link href={`/items/${i.id}`} className="flex min-h-12 items-center px-3 py-2 font-bold break-words hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
                {(locale === "am" ? i.nameAm : locale === "om" ? i.nameOm : null) || i.nameEn}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
