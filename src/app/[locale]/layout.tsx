import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { parseTheme, THEME_COOKIE, themeColorFor } from "@/lib/galmee/theme";
import { ethiopic, latin } from "../fonts";
import { NewDay } from "@/components/galmee/new-day";
import { NotSent } from "@/components/galmee/not-sent";
import "../globals.css";

// Every page needs this request's CSP nonce, so nothing is prerendered.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "App" });
  return {
    title: t("name"),
    description: t("tagline"),
    applicationName: t("name"),
    appleWebApp: { capable: true, title: t("shortName"), statusBarStyle: "default" },
    icons: {
      icon: "/icons/icon-192.png",
      apple: "/icons/apple-touch-icon.png",
    },
  };
}

/** The app's --trade colour (globals.css): the address bar follows the header in the chosen theme. */
const TRADE = "#0f4c5c";

export async function generateViewport(): Promise<Viewport> {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return { themeColor: themeColorFor(theme, TRADE), width: "device-width", initialScale: 1 };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html lang={locale} data-theme={theme} className={`h-full ${latin.variable} ${ethiopic.variable}`}>
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <ServiceWorkerRegister />
        <NewDay />
        <NotSent lang={locale} />
      </body>
    </html>
  );
}
