"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { saveCustomerSms } from "@/actions/sms";
import { KeptForm } from "@/components/galmee/kept-form";
import { Button } from "@/components/ui/button";
import { SMS_LANGS, type SmsLang } from "@/lib/weekly-sms";
import { cn } from "@/lib/utils";
import { steady } from "@/lib/galmee/steady";

/** Owner/manager on the customer page: does this shop get the weekly balance SMS, and in which language. */
export function CustomerSmsForm({ customerId, optedOut, lang }: { customerId: string; optedOut: boolean; lang: SmsLang }) {
  const t = useTranslations("Sms");
  const [state, formAction, pending] = useActionState(steady(saveCustomerSms), undefined);
  const [send, setSend] = useState(!optedOut);
  const [chosen, setChosen] = useState<SmsLang>(lang);
  const changed = send !== !optedOut || chosen !== lang;

  return (
    <KeptForm action={formAction} className="grid gap-3">
      <input type="hidden" name="customer" value={customerId} />
      <input type="hidden" name="send" value={send ? "1" : "0"} />
      <input type="hidden" name="lang" value={chosen} />
      <div role="group" aria-label={t("sendLabel")} className="grid grid-cols-2 gap-2">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={send === v}
            onClick={() => setSend(v)}
            className={cn(
              "min-h-12 rounded-md border px-2 text-sm font-semibold",
              send === v ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card",
            )}
          >
            {v ? t("sendYes") : t("sendNo")}
          </button>
        ))}
      </div>
      {send ? (
        <div role="group" aria-label={t("langLabel")} className="grid grid-cols-3 gap-2">
          {SMS_LANGS.map((l) => (
            <button
              key={l}
              type="button"
              lang={l}
              aria-pressed={chosen === l}
              onClick={() => setChosen(l)}
              className={cn(
                "min-h-12 rounded-md border px-2 text-sm font-semibold",
                chosen === l ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card",
              )}
            >
              {t(`lang_${l}`)}
            </button>
          ))}
        </div>
      ) : null}
      <Button type="submit" variant="outline" disabled={pending || !changed} aria-busy={pending} className="min-h-12 justify-self-start">
        {t("saveShop")}
      </Button>
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
    </KeptForm>
  );
}
