import { choosePassword } from "@/actions/password";
import { NewPasswordForm } from "@/components/galmee/password-forms";
import { mayChoosePassword } from "@/server/dal/new-password";
import { redirectTo } from "@/server/dal/session";

export default async function NewPasswordPage({ params }: PageProps<"/[locale]/new-password">) {
  const { locale } = await params;
  if (!(await mayChoosePassword())) return redirectTo("/forgot?link=old");
  return <NewPasswordForm lang={locale} action={choosePassword} forgotHref={`/${locale}/forgot`} />;
}
