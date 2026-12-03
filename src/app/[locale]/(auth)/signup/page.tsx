import { getTranslations } from "next-intl/server";
import { signup } from "@/actions/auth";
import { AuthForm } from "@/components/auth-form";
import { Link } from "@/i18n/navigation";
import { joinNext, MIN_PASSWORD } from "@/server/validation";

export default async function SignupPage({ searchParams }: PageProps<"/[locale]/signup">) {
  const [t, sp] = await Promise.all([getTranslations("Auth"), searchParams]);
  // Kept only when it is an invite link, so a new staffer lands back on it.
  const next = joinNext(sp.next);
  return (
    <section className="grid gap-5">
      <h1 className="text-[1.375rem] font-bold text-balance">{t("signupTitle")}</h1>
      <AuthForm
        namespace="Auth"
        action={signup}
        hidden={next ? { next } : undefined}
        submitLabel={t("signup")}
        fields={[
          { name: "email", label: t("email"), type: "email", autoComplete: "email", inputMode: "email" },
          {
            name: "password",
            label: t("password"),
            type: "password",
            autoComplete: "new-password",
            hint: t("passwordHint", { min: MIN_PASSWORD }),
          },
        ]}
      />
      <p className="text-center text-sm text-muted-foreground">
        {t("haveAccount")}{" "}
        <Link href={next ? { pathname: "/login", query: { next } } : "/login"} className="font-medium text-primary underline underline-offset-4">
          {t("login")}
        </Link>
      </p>
    </section>
  );
}
