"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck, Send, TriangleAlert } from "lucide-react";
import { sendCustomerStatement } from "@/actions/telegram";
import { Button } from "@/components/ui/button";
import { steady } from "@/lib/galmee/steady";

/** Owner/manager on the shop page, once the shop is on Telegram: send it its statement now. */
export function CustomerStatementSend({ customerId }: { customerId: string }) {
  const t = useTranslations("CustomerTelegram");
  const [state, formAction, pending] = useActionState(steady(sendCustomerStatement), undefined);

  return (
    <form action={formAction} className="grid gap-2">
      <input type="hidden" name="customer" value={customerId} />
      <Button type="submit" disabled={pending} aria-busy={pending} className="min-h-12 justify-self-start">
        <Send className="size-4" aria-hidden />
        {pending ? t("statementSending") : t("statementSend")}
      </Button>
      <p className="text-sm text-muted-foreground">{t("statementWhat")}</p>
      <div aria-live="polite">
        {state?.sent ? (
          <p className="flex items-center gap-2 text-sm text-money-in">
            <CircleCheck className="size-4 shrink-0" aria-hidden />
            {t("statementSent", { count: state.sent })}
          </p>
        ) : state?.error ? (
          <p role="alert" className="flex items-center gap-2 text-sm text-urgent">
            <TriangleAlert className="size-4 shrink-0" aria-hidden />
            {t(state.error)}
          </p>
        ) : null}
      </div>
    </form>
  );
}
