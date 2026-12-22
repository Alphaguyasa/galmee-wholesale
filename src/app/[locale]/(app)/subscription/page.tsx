import { setRequestLocale } from "next-intl/server";
import { Subscription } from "@/components/billing/subscription";
import { subscriptionStrings } from "@/lib/galmee/billing-payments";
import { getSession, redirectTo } from "@/server/dal/session";

/** The business's own subscription to Galmee: state, price, how to pay and the payments sent. Owner and manager. */
export default async function SubscriptionPage({ params }: PageProps<"/[locale]/subscription">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const { profile } = await getSession();
  if (profile.role !== "owner" && profile.role !== "manager") return redirectTo("/customers");
  // The name and number subscriptions are paid to; until it is set, the screen shows no payment steps.
  const payTo = process.env.GALMEE_PAY_TO?.trim() || null;

  return (
    <div className="grid max-w-md gap-5 px-4 pt-4 md:px-0 md:pt-0">
      <h1 className="text-[1.5625rem] leading-tight font-bold">{subscriptionStrings(locale).title}</h1>
      <Subscription lang={locale} role={profile.role} payTo={payTo} />
    </div>
  );
}
