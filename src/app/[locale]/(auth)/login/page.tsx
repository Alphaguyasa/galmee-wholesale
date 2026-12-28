import { getLocale, getTranslations } from "next-intl/server";
import { login } from "@/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { ForgotLink } from "@/components/galmee/password-forms";
import { Link } from "@/i18n/navigation";
import { joinNext } from "@/server/validation";

export default async function LoginPage({ searchParams }: PageProps<"/[locale]/login">) {
  const [t, sp, locale] = await Promise.all([getTranslations("Auth"), searchParams, getLocale()]);
  // Kept only when it is an invite link, so a new staffer lands back on it.
  const next = joinNext(sp.next);
  return (
    <section className="grid gap-5">
      <h1 className="text-[1.375rem] font-bold text-balance">{t("loginTitle")}</h1>
      <AuthForm
        namespace="Auth"
        action={login}
        hidden={next ? { next } : undefined}
        submitLabel={t("login")}
        fields={[
          { name: "email", label: t("email"), type: "email", autoComplete: "email", inputMode: "email" },
          { name: "password", label: t("password"), type: "password", autoComplete: "current-password" },
        ]}
      />
      <ForgotLink lang={locale} href={`/${locale}/forgot`} />
      <p className="text-center text-sm text-muted-foreground">
        {t("noAccount")}{" "}
        <Link href={next ? { pathname: "/signup", query: { next } } : "/signup"} className="font-medium text-primary underline underline-offset-4">
          {t("signup")}
        </Link>
      </p>
    </section>
  );
}
