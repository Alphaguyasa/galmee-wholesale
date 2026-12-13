import { getTranslations, setRequestLocale } from "next-intl/server";
import { CircleCheck, CircleDashed, MessageSquareText } from "lucide-react";
import { StatusBadge } from "@/components/galmee/status-badge";
import { WeeklySmsSwitch } from "@/components/weekly-sms-switch";
import type { AppLocale } from "@/i18n/routing";
import { addisToday } from "@/lib/daily-cash";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { canSwitchWeeklySms, MIN_SMS_BALANCE, nextMonday, planWeeklySms, SMS_LANGS, weeklySmsText } from "@/lib/weekly-sms";
import { getSession } from "@/server/dal/session";
import { getWeeklySmsInputs, getWeeklySmsOn } from "@/server/dal/sms";

const EXAMPLE_BALANCE = 1500;

export default async function SmsPage({ params, searchParams }: PageProps<"/[locale]/sms">) {
  const [{ locale: rawLocale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;

  const [t, session, on, inputs] = await Promise.all([
    getTranslations("Sms"),
    getSession(),
    getWeeklySmsOn(),
    getWeeklySmsInputs(),
  ]);
  const plan = planWeeklySms(inputs.customers, inputs.prefs);
  const monday = nextMonday(addisToday());
  const saved = sp.saved === "1" || sp.saved === "0";

  return (
    <div className="grid max-w-xl gap-5 px-4 pt-4 md:px-0 md:pt-0">
      <div>
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="mt-1 text-muted-foreground">{t("intro", { min: formatBirr(MIN_SMS_BALANCE, locale) })}</p>
      </div>

      {saved ? (
        <p role="status" className="rounded-md border border-paid p-3">
          {on ? t("savedOn") : t("savedOff")}
        </p>
      ) : null}

      <section className="grid gap-3">
        {on ? (
          <StatusBadge tone="ok" icon={CircleCheck} className="justify-self-start">
            {t("on")}
          </StatusBadge>
        ) : (
          <StatusBadge tone="neutral" icon={CircleDashed} className="justify-self-start">
            {t("off")}
          </StatusBadge>
        )}
        {canSwitchWeeklySms(session.profile.role) ? <WeeklySmsSwitch on={on} shops={plan.total} /> : <p className="text-sm">{t("ownerOnly")}</p>}
        <p className="text-sm text-muted-foreground">{t("costNote")}</p>
      </section>

      <section className="grid gap-2 border-y py-4">
        <h2 className="text-lg font-bold">
          {on
            ? t("nextOn", { date: formatEthiopianDate(monday, locale) })
            : t("nextOff")}
        </h2>
        <p className="money text-[2rem] leading-none">{t("shops", { count: plan.total })}</p>
        {plan.total > 0 ? (
          <p className="text-sm">
            {SMS_LANGS.filter((l) => plan.send[l] > 0)
              .map((l) => t("byLang", { lang: t(`lang_${l}`), count: plan.send[l] }))
              .join(" · ")}
          </p>
        ) : null}
        {plan.noPhone > 0 ? <p className="text-sm text-muted-foreground">{t("noPhone", { count: plan.noPhone })}</p> : null}
        {plan.optedOut > 0 ? <p className="text-sm text-muted-foreground">{t("optedOut", { count: plan.optedOut })}</p> : null}
      </section>

      <section className="grid gap-3">
        <h2 className="text-lg font-bold">{t("exampleTitle", { amount: formatBirr(EXAMPLE_BALANCE, locale) })}</h2>
        <ul className="grid gap-2">
          {SMS_LANGS.map((l) => (
            <li key={l} className="grid gap-1 rounded-md border bg-card p-3">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <MessageSquareText className="size-4" aria-hidden />
                {t(`lang_${l}`)}
              </span>
              <span lang={l} className="break-words">
                {weeklySmsText(l, session.tenant.name, EXAMPLE_BALANCE)}
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm">{t("perShop")}</p>
      </section>
    </div>
  );
}
