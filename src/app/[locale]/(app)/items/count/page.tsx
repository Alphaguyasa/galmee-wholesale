import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShelfCount } from "@/components/shelf-count";
import { Link, redirect } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { getSession } from "@/server/dal/session";
import { listCountItems } from "@/server/dal/shelf";

export default async function CountPage({ params }: PageProps<"/[locale]/items/count">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const [t, ti, session] = await Promise.all([getTranslations("ShelfCount"), getTranslations("Items"), getSession()]);
  if (session.profile.role === "staff") redirect({ href: "/items", locale });
  const items = await listCountItems(locale);

  return (
    <section className="grid max-w-xl gap-4 p-4 md:p-0">
      <Link href="/items" className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {ti("back")}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </div>
      {items.length === 0 ? <p>{ti("deliveriesNone")}</p> : <ShelfCount items={items} tenantId={session.tenant.id} />}
    </section>
  );
}
