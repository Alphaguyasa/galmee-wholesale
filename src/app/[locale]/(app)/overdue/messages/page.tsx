import { getTranslations, setRequestLocale } from "next-intl/server";
import { MessageSquareText } from "lucide-react";
import { EmptyState } from "@/components/galmee/empty-state";
import { PhoneMessages } from "@/components/galmee/phone-messages";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { planRound } from "@/lib/collection";
import { addisToday } from "@/lib/daily-cash";
import { formatBirr } from "@/lib/money";
import { shopMessages, shopMessageText, type ShopMessageKind } from "@/lib/shop-messages";
import { DEFAULT_SMS_LANG } from "@/lib/weekly-sms";
import { listAgeing } from "@/server/dal/customers";
import { getOpenPromises } from "@/server/dal/promises";
import { getSession } from "@/server/dal/session";
import { listSmsPrefs } from "@/server/dal/sms";

const ORDER: ShopMessageKind[] = ["today", "tomorrow", "broken", "old", "other"];

/** Reminders written and ready, each in the shop's own language, sent from the seller's phone one tap at a time. */
export default async function ShopMessagesPage({ params }: PageProps<"/[locale]/overdue/messages">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  const today = addisToday();
  const [t, tOverdue, tSms, { tenant, userId }, ageing, promises, prefs] = await Promise.all([
    getTranslations("ShopMessages"),
    getTranslations("Overdue"),
    getTranslations("Sms"),
    getSession(),
    listAgeing(),
    getOpenPromises(),
    listSmsPrefs(),
  ]);
  const { messages, optedOut } = shopMessages(planRound(ageing, promises), prefs, today, DEFAULT_SMS_LANG);
  const groups = ORDER.map((kind) => ({
    title: t(kind),
    rows: messages
      .filter((m) => m.kind === kind)
      .map((m) => ({ key: m.key, name: m.name, phone: m.phone, text: shopMessageText(m, tenant.name), detail: t("detail", { amount: formatBirr(m.owed, locale), lang: tSms(`lang_${m.lang}`) }) })),
  })).filter((g) => g.rows.length > 0);

  return (
    <div className="grid max-w-2xl grid-cols-1 gap-5 px-4 pt-4 md:px-0 md:pt-0">
      <div>
        <Link href="/overdue" className="inline-flex min-h-12 items-center text-primary underline underline-offset-4">
          {tOverdue("title")}
        </Link>
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
      </div>
      {groups.length === 0 ? <EmptyState icon={MessageSquareText} message={t("empty")} /> : <PhoneMessages groups={groups} scope={`wholesale:${tenant.id}:${userId}`} today={today} lang={locale} />}
      <div className="grid gap-1 text-sm text-muted-foreground">
        {groups.length > 0 ? <p>{t("language")}</p> : null}
        {optedOut > 0 ? <p>{t("optedOut", { count: optedOut })}</p> : null}
      </div>
    </div>
  );
}
