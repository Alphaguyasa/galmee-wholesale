"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Check, TriangleAlert, Undo2 } from "lucide-react";
import { confirmPayment, takePaymentBack, type IncomingState } from "@/actions/incoming";
import { Button } from "@/components/ui/button";
import { steady } from "@/lib/galmee/steady";
import { useBilling } from "@/lib/galmee/use-billing";

/** One tap: writes a payment on the shop's account, or takes it back. */
export function IncomingButton({ eventId, undo = false, label, name }: { eventId: string; undo?: boolean; label: string; name: string }) {
  const t = useTranslations("Incoming");
  const { locked } = useBilling();
  const action: (prev: IncomingState, data: FormData) => Promise<IncomingState> = undo ? takePaymentBack : confirmPayment;
  const [state, formAction, pending] = useActionState(steady(action), undefined);
  const error = locked ? "errorLocked" : state?.error;
  const Icon = undo ? Undo2 : Check;
  return (
    <form action={formAction} className="col-span-2 grid gap-2">
      <input type="hidden" name="event" value={eventId} />
      {error ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {t(error)}
        </p>
      ) : null}
      <Button type="submit" size="lg" variant={undo ? "outline" : "default"} disabled={pending || locked} aria-busy={pending} aria-label={`${label}: ${name}`} className="justify-self-start">
        <Icon className="size-5" aria-hidden />
        {label}
      </Button>
    </form>
  );
}
