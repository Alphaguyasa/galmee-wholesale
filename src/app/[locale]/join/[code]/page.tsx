import { setRequestLocale } from "next-intl/server";
import { normalizeCode } from "@/lib/galmee/staff";
import { JoinPage } from "../join-page";

export default async function Page({ params }: PageProps<"/[locale]/join/[code]">) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  // Only the code's own characters reach the form; anything else in the link is dropped.
  let raw = code;
  try {
    raw = decodeURIComponent(code);
  } catch {
    // A broken %-escape: keep the raw text, the filter below cleans it.
  }
  return <JoinPage code={normalizeCode(raw).replace(/[^A-Z0-9]/g, "").slice(0, 6)} />;
}
