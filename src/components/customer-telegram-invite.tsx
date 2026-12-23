"use client";

import { useActionState, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Copy, Printer, Send, TriangleAlert } from "lucide-react";
import { inviteCustomerTelegram } from "@/actions/telegram";
import { printReceipt } from "@/components/galmee/print-receipt-button";
import { ReceiptQr } from "@/components/galmee/receipt-qr";
import { Button } from "@/components/ui/button";
import { steady } from "@/lib/galmee/steady";

/**
 * Owner/manager on the shop page: a one-time Telegram link for the shop, as a QR to scan at the counter, a link to
 * copy, and a 58 mm slip to print and hand over. The link works once, for 15 minutes.
 */
export function CustomerTelegramInvite({ customerId, shopName, businessName }: { customerId: string; shopName: string; businessName: string }) {
  const t = useTranslations("CustomerTelegram");
  const [state, formAction, pending] = useActionState(steady(inviteCustomerTelegram), undefined);
  const [copied, setCopied] = useState(false);
  // The print slip goes straight under <body> (so only it prints); that needs the browser.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const slipRef = useRef<HTMLDivElement>(null);

  if (!state?.url) {
    return (
      <form action={formAction} className="grid gap-2">
        <input type="hidden" name="customer" value={customerId} />
        <Button type="submit" variant="outline" disabled={pending} aria-busy={pending} className="min-h-12 justify-self-start">
          <Send className="size-4" aria-hidden />
          {t("invite")}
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

  const url = state.url;
  return (
    <div className="grid gap-3">
      <p className="text-sm">{t("scanHint")}</p>
      <div className="justify-self-start rounded-md bg-white p-2">
        <ReceiptQr value={url} size={176} label={t("qrLabel")} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-12"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          <Copy className="size-4" aria-hidden />
          {copied ? t("copied") : t("copy")}
        </Button>
        <Button type="button" variant="outline" className="min-h-12" onClick={() => printReceipt(slipRef.current)}>
          <Printer className="size-4" aria-hidden />
          {t("printSlip")}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("expires")}</p>
      {mounted
        ? createPortal(
            <div ref={slipRef} className="galmee-receipt receipt-58 hidden text-center print:grid print:justify-items-center print:gap-1">
              <p className="font-bold">{businessName}</p>
              <p>{shopName}</p>
              <p className="font-bold">{t("slipTitle")}</p>
              <ReceiptQr value={url} size={150} label={t("qrLabel")} />
              <p className="text-xs">{t("slipHint")}</p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function noop() {
  return () => {};
}
