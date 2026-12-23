"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CircleCheck, Send, TriangleAlert } from "lucide-react";
import { sendReceipt } from "@/actions/telegram";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { RECEIPT_SEND_LIMIT } from "@/lib/receipt-telegram";
import type { ReceiptKind } from "@/lib/receipt";
import { steady } from "@/lib/galmee/steady";

/** Under a receipt: send it to the shop's Telegram, or say how the shop gets connected. */
export function ReceiptTelegram({
  kind,
  id,
  customerId,
  connected,
  sends,
}: {
  kind: ReceiptKind;
  id: string;
  customerId: string;
  /** Null for staff, who may send but do not see the connections. */
  connected: boolean | null;
  sends: number;
}) {
  const t = useTranslations("Receipt");
  const [state, formAction, pending] = useActionState(steady(sendReceipt), undefined);

  if (connected === false) {
    return (
      <p className="text-sm text-muted-foreground print:hidden">
        {t("tgInvite")}{" "}
        <Link href={`/customers/${customerId}`} className="inline-flex min-h-6 items-center text-primary underline underline-offset-4">
          {t("tgInviteLink")}
        </Link>
      </p>
    );
  }
  const used = sends >= RECEIPT_SEND_LIMIT;

  return (
    <form action={formAction} className="grid gap-2 print:hidden">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="customer" value={customerId} />
      {used ? null : (
        <Button type="submit" variant="outline" disabled={pending} aria-busy={pending} className="min-h-12 justify-self-start">
          <Send className="size-4" aria-hidden />
          {pending ? t("tgSending") : t("tgSend")}
        </Button>
      )}
      {sends > 0 ? <p className="text-sm text-muted-foreground">{used ? t("tgLimit") : t("tgSentBefore", { count: sends })}</p> : null}
      <div aria-live="polite">
        {state?.sent ? (
          <p className="flex items-center gap-2 text-sm text-money-in">
            <CircleCheck className="size-4 shrink-0" aria-hidden />
            {t("tgSent")}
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
