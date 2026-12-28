import { getTranslations, setRequestLocale } from "next-intl/server";
import { CircleCheck, CircleDashed } from "lucide-react";
import { decideTelegramChat, disconnectTelegram, saveMessageTimes } from "@/actions/telegram";
import { NotifySettingsForm } from "@/components/galmee/notify-settings-form";
import { StatusBadge } from "@/components/galmee/status-badge";
import { TelegramConfirmCard } from "@/components/galmee/telegram-confirm-card";
import { TelegramConnect } from "@/components/telegram-connect";
import { Button } from "@/components/ui/button";
import type { AppLocale } from "@/i18n/routing";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { getSession } from "@/server/dal/session";
import { getNotifySettings, getPendingTelegramChats, listMyTelegramLinks } from "@/server/dal/telegram";
import { TapForm } from "@/components/galmee/tap-form";

const LANGS = ["am", "om", "en"] as const;

export default async function TelegramPage({ params }: PageProps<"/[locale]/telegram">) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;

  const [session, t] = await Promise.all([getSession(), getTranslations("Telegram")]);
  const [links, waiting, notify] = await Promise.all([
    listMyTelegramLinks(session.userId),
    getPendingTelegramChats(),
    getNotifySettings(),
  ]);
  const isOwner = session.profile.role === "owner" || session.profile.role === "manager";

  return (
    <div className="grid max-w-xl gap-4 px-4 pt-4 md:px-0 md:pt-0">
      <div>
        <h1 className="text-[1.375rem] font-bold">{t("title")}</h1>
        <p className="mt-1 text-muted-foreground">{isOwner ? t("introOwner") : t("introStaff")}</p>
      </div>

      <TelegramConfirmCard lang={locale} chats={waiting} now={new Date().toISOString()} onDecide={decideTelegramChat} />

      {links.length === 0 ? (
        <StatusBadge tone="neutral" icon={CircleDashed} className="justify-self-start">
          {t("notConnected")}
        </StatusBadge>
      ) : (
        <ul className="divide-y divide-border border-y">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="grid gap-1">
                <StatusBadge tone="ok" icon={CircleCheck} className="justify-self-start">
                  {t("connected")}
                </StatusBadge>
                <span className="text-sm text-muted-foreground">
                  {t("since", {
                    date: formatEthiopianDate(l.createdAt, locale),
                    lang: t(`lang_${(LANGS as readonly string[]).includes(l.lang) ? l.lang : "am"}`),
                  })}
                </span>
              </span>
              <TapForm action={disconnectTelegram}>
                <input type="hidden" name="link" value={l.id} />
                <Button type="submit" variant="outline" size="lg" className="min-h-12">
                  {t("disconnect")}
                </Button>
              </TapForm>
            </li>
          ))}
        </ul>
      )}

      <TelegramConnect connected={links.length > 0} />

      <NotifySettingsForm initial={notify} lang={locale} canEdit={isOwner} onSave={saveMessageTimes} />
    </div>
  );
}
