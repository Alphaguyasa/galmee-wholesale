"use client";

import { useActionState, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { switchWeeklySms } from "@/actions/sms";
import { KeptForm } from "@/components/galmee/kept-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkTypedCount } from "@/lib/weekly-sms";
import { steady } from "@/lib/galmee/steady";

/**
 * Owner switch for the Monday balance SMS of the whole business. Turning it on messages every listed shop, so the
 * owner types the number of shops first (checked again on the server); turning it off needs no confirmation.
 */
export function WeeklySmsSwitch({ on, shops }: { on: boolean; shops: number }) {
  const t = useTranslations("Sms");
  const [state, formAction, pending] = useActionState(steady(switchWeeklySms), undefined);
  const [typed, setTyped] = useState("");
  const confirmId = useId();
  const hintId = useId();
  const ready = on || checkTypedCount(typed, shops) === "ok";

  return (
    <KeptForm action={formAction} className="grid gap-3">
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      {on ? null : (
        <div className="grid max-w-sm gap-1.5 rounded-md border border-dashed p-3">
          <p id={hintId} className="text-sm">
            {t("confirmHint", { count: shops })}
          </p>
          <Label htmlFor={confirmId} className="font-semibold">
            {t("confirmLabel", { count: shops })}
          </Label>
          <Input
            id={confirmId}
            name="confirm"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            maxLength={6}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-describedby={hintId}
            aria-invalid={state?.error === "errorConfirmMismatch" || undefined}
            className="money h-12 w-28 text-lg"
          />
        </div>
      )}
      <Button
        type="submit"
        size="lg"
        variant={on ? "outline" : "default"}
        disabled={pending || !ready}
        aria-busy={pending}
        className="min-h-12 justify-self-start"
      >
        {on ? t("turnOff") : t("turnOn")}
      </Button>
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
    </KeptForm>
  );
}
