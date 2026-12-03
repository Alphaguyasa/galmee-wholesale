import { setRequestLocale } from "next-intl/server";
import { JoinPage } from "./join-page";

export default async function Page({ params }: PageProps<"/[locale]/join">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <JoinPage />;
}
