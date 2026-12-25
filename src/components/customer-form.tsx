"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { createCustomer, editCustomer } from "@/actions/customers";
import { KeptForm } from "@/components/galmee/kept-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import { useBilling } from "@/lib/galmee/use-billing";
import { steady } from "@/lib/galmee/steady";

export type CustomerFormValues = { id: string; name: string; phone: string | null; creditLimit: number | null; notes: string | null };

/** Adds a customer, or corrects one. What was typed stays in the fields when the server refuses it. */
export function CustomerForm({ customer }: { customer?: CustomerFormValues }) {
  const t = useTranslations("Customers");
  const { locked } = useBilling();
  const [state, formAction, pending] = useActionState(steady(customer ? editCustomer : createCustomer), undefined);
  const [v, setV] = useState({
    name: customer?.name ?? "",
    phone: customer?.phone ?? "",
    creditLimit: customer?.creditLimit != null ? String(customer.creditLimit) : "",
    notes: customer?.notes ?? "",
  });
  const bind = (name: keyof typeof v) => ({
    id: name,
    name,
    value: v[name],
    onChange: (e: { target: { value: string } }) => setV((prev) => ({ ...prev, [name]: e.target.value })),
    autoComplete: "off",
  });
  const error = locked ? "errorLocked" : state?.error;
  const wrong = (...errors: string[]) => (error && errors.includes(error) ? { "aria-invalid": true, "aria-errormessage": "customer-form-error" } : {});

  return (
    <KeptForm action={formAction} className="grid gap-4">
      {customer ? <input type="hidden" name="customer" value={customer.id} /> : null}
      <div className="grid gap-2">
        <Label htmlFor="name">{t("name")}</Label>
        <Input {...bind("name")} required maxLength={120} {...wrong("errorName")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="phone">{t("phone")}</Label>
        <Input {...bind("phone")} type="tel" inputMode="tel" {...wrong("errorPhone", "errorPhoneTaken")} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="creditLimit">{t("creditLimit")}</Label>
        <Input {...bind("creditLimit")} inputMode="decimal" aria-describedby="creditLimit-hint" className="money" {...wrong("errorLimit")} />
        <p id="creditLimit-hint" className="text-sm text-muted-foreground">
          {t("creditLimitHint")}
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="notes">{t("notes")}</Label>
        <textarea
          {...bind("notes")}
          rows={2}
          maxLength={300}
          aria-describedby="notes-hint"
          className="w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          {...wrong("errorNotes")}
        />
        <p id="notes-hint" className="text-sm text-muted-foreground">
          {t("notesHint")}
        </p>
      </div>
      {error ? (
        <p id="customer-form-error" role="alert" className="text-sm text-destructive">
          {t(error, { name: state?.other?.name ?? "" })}{" "}
          {state?.other && (error === "errorPhoneTaken" || error === "errorSameName") ? (
            <Link href={`/customers/${state.other.id}`} className="inline-flex min-h-12 items-center font-bold underline underline-offset-4">
              {t("openCustomer")}
            </Link>
          ) : null}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending || locked} aria-busy={pending}>
        {t("save")}
      </Button>
    </KeptForm>
  );
}
