import { getLocale, getTranslations } from "next-intl/server";
import { AppShell } from "@/components/app-shell";
import { BillingFrame } from "@/components/billing/billing-frame";
import { BillingBanner } from "@/components/galmee/billing-banner";
import { PageKeeper } from "@/components/galmee/page-keeper";
import { getSession } from "@/server/dal/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [{ userId, profile, tenant }, tRoles, locale] = await Promise.all([getSession(), getTranslations("Roles"), getLocale()]);
  const canPay = profile.role === "owner" || profile.role === "manager";
  return (
    <BillingFrame tenantId={tenant.id}>
      <AppShell
        tenantName={tenant.name}
        logoUrl={tenant.logoUrl}
        userName={profile.fullName}
        roleLabel={tRoles(profile.role)}
        role={profile.role}
        notice={<BillingBanner lang={locale} howToPayHref={canPay ? `/${locale}/subscription#pay` : undefined} />}
      >
        {/* The shops (with the page of each, see public/sw.js) and the cash of the day open without a network. */}
        <PageKeeper key={locale} userId={userId} always={[`/${locale}/customers`, `/${locale}/cash`, `/${locale}/cash/sell`]} />
        {children}
      </AppShell>
    </BillingFrame>
  );
}
