"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Send, TriangleAlert } from "lucide-react";
import { connectTelegram } from "@/actions/telegram";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { steady } from "@/lib/galmee/steady";

export function TelegramConnect({ connected }: { connected: boolean }) {
  const t = useTranslations("Telegram");
  const [state, formAction, pending] = useActionState(steady(connectTelegram), undefined);

  if (state?.url) {
    return (
      <div className="grid gap-2">
        <a href={state.url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "lg" }), "min-h-12 justify-self-start")}>
          <Send className="size-4" aria-hidden />
          {t("open")}
        </a>
        <p className="text-sm text-muted-foreground">{t("openHint")}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-2">
      <Button type="submit" size="lg" disabled={pending} className="min-h-12 justify-self-start">
        <Send className="size-4" aria-hidden />
        {connected ? t("connectAnother") : t("connect")}
      </Button>
      {state?.error ? (
        <p role="alert" className="flex items-center gap-2 text-sm text-urgent">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          {t(state.error)}
        </p>
      ) : null}
    </form>
  );
}
