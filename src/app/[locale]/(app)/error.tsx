"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useReportError } from "@/components/errors/use-report-error";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("Common");
  useReportError(error);
  return (
    <div role="alert" className="grid max-w-md gap-3 p-4">
      <h1 className="text-lg font-bold">{t("loadError")}</h1>
      <Button onClick={reset}>{t("retry")}</Button>
    </div>
  );
}
