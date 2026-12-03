import { setRequestLocale } from "next-intl/server";
import { StaffScreen } from "@/components/staff/staff-screen";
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
