"use client";

import { useLocale, useTranslations } from "next-intl";
import type { AppLocale } from "@/i18n/routing";
import { margin } from "@/lib/item-book";
import { formatBirr } from "@/lib/money";

/** What one unit earns at this price, so a price under the cost is seen before it is saved. */
export function MarginLine({ price, cost }: { price: number; cost: number }) {
  const t = useTranslations("Items");
  const locale = useLocale() as AppLocale;
  const m = margin(price, cost);
  if (!m) return null;
  if (m.state === "loss") return <p className="money text-sm font-semibold text-owed">{t("loses", { amount: formatBirr(-m.earned, locale) })}</p>;
  return (
    <p className={`money text-sm ${m.state === "thin" ? "font-semibold text-warn" : "text-muted-foreground"}`}>
      {t("earns", { amount: formatBirr(m.earned, locale), percent: m.percent })}
    </p>
  );
}
