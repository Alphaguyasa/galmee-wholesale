import { notFound } from "next/navigation";

/** Any path the app does not have lands on the localized not-found page, inside the [locale] layout. */
export default function CatchAll() {
  notFound();
}
