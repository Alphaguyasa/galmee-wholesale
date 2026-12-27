"use client";

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { saveSupplier, saveSupplierEntry, strikeOutEntry, type SupplierFormState } from "@/actions/suppliers";
import { ClientRefInput } from "@/components/galmee/client-ref-input";
import { EthDateFields } from "@/components/galmee/period-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppLocale } from "@/i18n/routing";
import { shiftIsoDay } from "@/lib/daily-cash";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { fieldsToDay } from "@/lib/galmee/period-picker";
import { useBilling } from "@/lib/galmee/use-billing";
import { METHODS } from "@/components/credit-sale-form";
import { steady } from "@/lib/galmee/steady";

type Action = (prev: SupplierFormState, formData: FormData) => Promise<SupplierFormState>;

/** The frame of the three forms: what was typed stays when the server refuses it (an `action=` form is emptied). */
function SupplierFrame({ action, submit, disabled = false, children }: { action: Action; submit: string; disabled?: boolean; children: ReactNode }) {
  const t = useTranslations("Suppliers");
  const { locked } = useBilling();
  const [state, formAction, pending] = useActionState(steady(action), undefined);
  const error = locked ? "errorLocked" : state?.error;
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => formAction(data));
  }
  return (
    <form onSubmit={send} className="grid gap-4">
      {children}
      {error ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {t(error)}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending || locked || disabled} aria-busy={pending} className="h-auto min-h-12 whitespace-normal">
        {submit}
      </Button>
    </form>
  );
}

export function SupplierForm({ supplier }: { supplier?: { id: string; name: string; phone: string | null; note: string | null; active: boolean } }) {
  const t = useTranslations("Suppliers");
  return (
    <SupplierFrame action={saveSupplier} submit={t("save")}>
      {supplier ? <input type="hidden" name="supplier" value={supplier.id} /> : null}
      <div className="grid gap-2">
        <Label htmlFor="name">{t("name")}</Label>
        <Input id="name" name="name" required maxLength={120} autoComplete="off" defaultValue={supplier?.name} className="h-12 text-base" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="phone">{t("phone")}</Label>
        <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="off" defaultValue={supplier?.phone ?? ""} className="h-12 text-base" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="note">{t("note")}</Label>
        <Input id="note" name="note" maxLength={300} autoComplete="off" defaultValue={supplier?.note ?? ""} aria-describedby="note-hint" className="h-12 text-base" />
        <p id="note-hint" className="text-sm text-muted-foreground">
          {t("noteHint")}
        </p>
      </div>
      {supplier ? (
        <label className="flex min-h-12 items-center gap-3">
          <input type="checkbox" name="hidden" defaultChecked={!supplier.active} className="size-6 accent-primary" />
          {t("hide")}
        </label>
      ) : null}
    </SupplierFrame>
  );
}

/** A bill (goods taken on credit) or a payment to the supplier. */
export function SupplierEntryForm({
  supplierId,
  kind,
  owed,
  today,
  start,
}: {
  supplierId: string;
  kind: "bill" | "payment";
  owed: number;
  today: string;
  /** Filled in beforehand: a delivery whose debt could not be written down. */
  start?: { amount: string; note: string };
}) {
  const t = useTranslations("Suppliers");
  const tc = useTranslations("Customers");
  const ts = useTranslations("Sales");
  const locale = useLocale() as AppLocale;
  const [clientRef] = useState(() => crypto.randomUUID());
  const [day, setDay] = useState(today);
  const [due, setDue] = useState("");
  const [amount, setAmount] = useState(start?.amount ?? "");
  const wrongDay = day > today || day < shiftIsoDay(today, -366);
  const wrongDue = due !== "" && due < day;

  return (
    <SupplierFrame action={saveSupplierEntry} submit={t(kind === "bill" ? "saveBill" : "savePayment")} disabled={wrongDay || wrongDue}>
      <input type="hidden" name="supplier" value={supplierId} />
      <input type="hidden" name="kind" value={kind} />
      <ClientRefInput value={clientRef} />
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="due" value={due} />
      <div className="grid gap-2">
        <Label htmlFor="amount">{t(kind === "bill" ? "billAmount" : "paymentAmount")}</Label>
        <Input id="amount" name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} required inputMode="decimal" autoComplete="off" className="money h-12 text-base" />
        {kind === "payment" && owed > 0 ? (
          <Button type="button" variant="outline" className="min-h-12 justify-self-start" onClick={() => setAmount(String(owed))}>
            {t("payAll")}
          </Button>
        ) : null}
      </div>
      {kind === "payment" ? (
        <div className="grid gap-2">
          <Label htmlFor="method">{tc("method")}</Label>
          <select id="method" name="method" defaultValue="cash" className="h-12 rounded-md border border-input bg-card px-3 text-base">
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {tc(m.key)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="grid gap-2">
        <EthDateFields legend={t(kind === "bill" ? "billDay" : "paymentDay")} lang={locale} today={today} value={isoToEth(day)} onChange={(e) => setDay(fieldsToDay(e))} />
        <p aria-live="polite" className={wrongDay ? "text-sm font-semibold text-destructive" : "text-sm font-semibold"}>
          {wrongDay ? t("errorDay") : formatEthiopianDate(day, locale)}
        </p>
      </div>
      {kind === "bill" ? (
        <div className="grid gap-2">
          {due ? (
            <>
              <EthDateFields legend={t("due")} lang={locale} today={shiftIsoDay(today, 366)} value={isoToEth(due)} onChange={(e) => setDue(fieldsToDay(e))} />
              <p aria-live="polite" className={wrongDue ? "text-sm font-semibold text-destructive" : "text-sm font-semibold"}>
                {wrongDue ? t("errorDue") : formatEthiopianDate(due, locale)}
              </p>
              <Button type="button" variant="ghost" className="min-h-12 justify-self-start px-0 underline underline-offset-4" onClick={() => setDue("")}>
                {ts("dueRemove")}
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm font-bold">{t("due")}</p>
              <Button type="button" variant="outline" className="min-h-12 justify-self-start" onClick={() => setDue(shiftIsoDay(day, 30))}>
                {ts("dueAdd")}
              </Button>
            </>
          )}
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="note">{t("entryNote")}</Label>
        <Input id="note" name="note" maxLength={200} autoComplete="off" defaultValue={start?.note} className="h-12 text-base" />
      </div>
    </SupplierFrame>
  );
}

export function StrikeOutForm({ supplierId, entryId }: { supplierId: string; entryId: string }) {
  const t = useTranslations("Suppliers");
  return (
    <SupplierFrame action={strikeOutEntry} submit={t("strikeOut")}>
      <input type="hidden" name="supplier" value={supplierId} />
      <input type="hidden" name="entry" value={entryId} />
      <div className="grid gap-2">
        <Label htmlFor="reason">{t("reason")}</Label>
        <Input id="reason" name="reason" required minLength={3} maxLength={200} autoComplete="off" className="h-12 text-base" />
      </div>
    </SupplierFrame>
  );
}
