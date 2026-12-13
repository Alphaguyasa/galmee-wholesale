"use client";

import { QuickAddLoop } from "@/components/galmee/quick-add-loop";
import { saveOpeningBalance } from "@/actions/opening";
import type { AppLocale } from "@/i18n/routing";
import { formatBirr } from "@/lib/money";

export function OpeningBalanceLoop({ locale }: { locale: AppLocale }) {
  return <QuickAddLoop lang={locale} onSave={saveOpeningBalance} formatAmount={(santim) => formatBirr(santim / 100, locale)} />;
}
