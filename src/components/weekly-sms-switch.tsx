"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { switchWeeklySms } from "@/actions/sms";
import { Button } from "@/components/ui/button";

/** Owner switch for the Monday balance SMS of the whole business. */
export function WeeklySmsSwitch({ on }: { on: boolean }) {
  const t = useTranslations("Sms");
  const [state, formAction, pending] = useActionState(switchWeeklySms, undefined);
  return (
    <form action={formAction} className="grid gap-1">
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <Button
        type="submit"
        size="lg"
        variant={on ? "outline" : "default"}
        disabled={pending}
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
    </form>
  );
}
