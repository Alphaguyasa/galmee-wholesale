import { getTranslations } from "next-intl/server";
import { Gauge } from "lucide-react";
import type { AppLocale } from "@/i18n/routing";
import type { CeilingSuggestion } from "@/lib/credit-ceiling";
import { formatBirr } from "@/lib/money";

/** "Suggested ceiling 2,500 birr — typically repays in 11 days." Informs only; the credit limit is the stop. */
export async function CeilingNote({ suggestion, locale }: { suggestion: CeilingSuggestion; locale: AppLocale }) {
  const t = await getTranslations("Grade");
  return (
    <p className="flex items-start gap-1.5 text-sm">
      <Gauge className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <span>
        {t("ceiling", { amount: formatBirr(suggestion.ceiling, locale), days: suggestion.typicalDays })}{" "}
        <span className="text-muted-foreground">{t("ceilingBecause", { count: suggestion.repayments })}</span>
      </span>
    </p>
  );
}
