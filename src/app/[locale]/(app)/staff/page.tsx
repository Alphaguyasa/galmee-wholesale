import { setRequestLocale } from "next-intl/server";
import { StaffScreen } from "@/components/staff/staff-screen";
import { staffStrings } from "@/lib/galmee/staff";
import { getSession, redirectTo } from "@/server/dal/session";
import { getStaffOverview } from "@/server/dal/staff";

/** Staff and invites: owner and manager only (the staff_* functions check the same). */
export default async function StaffPage({ params }: PageProps<"/[locale]/staff">) {
  const { locale } = await params;
  setRequestLocale(locale);

  const session = await getSession();
  if (session.profile.role !== "owner" && session.profile.role !== "manager") return redirectTo("/customers");
  const { members, invites } = await getStaffOverview();

  return (
    <div className="grid max-w-xl gap-4 px-4 pt-4 md:px-0 md:pt-0">
      {/* The shared staff list titles itself with an h2; the page's own title is for screen readers. */}
      <h1 className="sr-only">{staffStrings(locale).title}</h1>
      <StaffScreen
        lang={locale}
        business={session.tenant.name}
        myRole={session.profile.role}
        myUserId={session.userId}
        members={members}
        invites={invites}
      />
    </div>
  );
}
