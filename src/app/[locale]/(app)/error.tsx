"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useReportError } from "@/components/errors/use-report-error";

/** `retry` asks the server again; `reset` alone would only draw the same failure once more. */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("Common");
  useReportError(error);
  return (
    <div role="alert" className="grid max-w-md gap-3 p-4">
      <h1 className="text-lg font-bold">{t("loadError")}</h1>
      <Button onClick={retry}>{t("retry")}</Button>
    </div>
  );
}
