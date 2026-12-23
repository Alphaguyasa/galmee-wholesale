"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { setWholesaleBuyer } from "@/actions/customers";
import { Button } from "@/components/ui/button";
import { steady } from "@/lib/galmee/steady";

/** Owner/manager switch on the customer page: buys at the wholesale price, or at retail. */
export function WholesaleBuyerToggle({ customerId, on }: { customerId: string; on: boolean }) {
  const t = useTranslations("Customers");
  const [state, formAction, pending] = useActionState(steady(setWholesaleBuyer), undefined);
  return (
    <form action={formAction} className="grid justify-items-end gap-1">
      <input type="hidden" name="customer" value={customerId} />
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <Button type="submit" variant="outline" disabled={pending} aria-busy={pending} className="min-h-12">
        {on ? t("wholesaleTurnOff") : t("wholesaleTurnOn")}
      </Button>
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
    </form>
  );
}
