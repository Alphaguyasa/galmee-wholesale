import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** A record that does not exist, inside the app: the header and navigation stay around it. */
export default async function NotFound() {
  const t = await getTranslations("Common");
  return (
    <div className="grid max-w-sm justify-items-start gap-4 p-4 md:p-0">
      <h1 className="text-[1.375rem] font-bold">{t("notFoundTitle")}</h1>
      <p>{t("notFoundBody")}</p>
      <Link href="/" className={cn(buttonVariants({ size: "lg" }))}>
        {t("notFoundHome")}
      </Link>
    </div>
  );
}
