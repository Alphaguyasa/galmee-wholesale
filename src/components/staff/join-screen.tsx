"use client";

import { useLocale } from "next-intl";
import { JoinForm } from "@/components/galmee/join-form";
import { useRouter } from "@/i18n/navigation";
import { INVITE_CODE } from "@/lib/galmee/staff";
import { joinWithCode } from "@/actions/staff";

/** /join and /join/<code>: redeem a staff invite, then open the business's customer list. */
export function JoinScreen({ code, signedIn }: { code?: string; signedIn: boolean }) {
  const locale = useLocale();
  const router = useRouter();
  // Signing in or up from an invite link comes straight back here with the code.
  const back = code && INVITE_CODE.test(code) ? `?next=${encodeURIComponent(`/join/${code}`)}` : "";
  return (
    <JoinForm
      lang={locale}
      initialCode={code}
      signedIn={signedIn}
      loginHref={`/${locale}/login${back}`}
      signupHref={`/${locale}/signup${back}`}
      onRedeem={async (c, name) => {
        const status = await joinWithCode(c, name);
        if (status === "ok") {
          router.replace("/customers");
          router.refresh();
        }
        return status;
      }}
    />
  );
}
