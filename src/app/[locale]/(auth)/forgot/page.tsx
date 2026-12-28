import { requestReset } from "@/actions/password";
import { ForgotForm } from "@/components/galmee/password-forms";

export default async function ForgotPage({ params, searchParams }: PageProps<"/[locale]/forgot">) {
  const [{ locale }, { link }] = await Promise.all([params, searchParams]);
  return <ForgotForm lang={locale} action={requestReset} oldLink={link === "old"} loginHref={`/${locale}/login`} />;
}
