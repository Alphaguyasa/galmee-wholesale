"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Share2 } from "lucide-react";

/**
 * Hands the statement text to the phone's share menu (Telegram, WhatsApp, SMS…); where there is none, copies it.
 * The app sends nothing itself: the owner chooses the chat.
 */
export function StatementShareButton({ text }: { text: string }) {
  const t = useTranslations("Customers");
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function share() {
    setState("idle");
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch (e) {
      // Closing the share menu is not a failure.
      if (!(e instanceof DOMException && e.name === "AbortError")) setState("failed");
    }
  }

  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={() => void share()}
        className="inline-flex min-h-12 items-center gap-1.5 text-sm text-primary underline underline-offset-4"
      >
        <Share2 className="size-4" aria-hidden />
        {t("shareStatement")}
      </button>
      <span aria-live="polite" className="text-sm empty:hidden">
        {state === "copied" ? t("shareCopied") : state === "failed" ? t("shareFailed") : ""}
      </span>
    </span>
  );
}
