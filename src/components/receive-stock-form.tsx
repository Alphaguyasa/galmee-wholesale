"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { addStock } from "@/actions/items";
import { ClientRefInput } from "@/components/galmee/client-ref-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { steady } from "@/lib/galmee/steady";

export function ReceiveStockForm({
  itemId,
  unit,
  lastCost,
  suppliers = [],
}: {
  itemId: string;
  unit: string;
  lastCost: number;
  /** The suppliers to choose from when goods are taken on credit; none when the business keeps no supplier book. */
  suppliers?: { id: string; name: string }[];
}) {
  const t = useTranslations("Items");
  const [state, formAction, pending] = useActionState(steady(addStock), undefined);
  // Sent twice, the delivery is counted once, and owed once in the supplier's book.
  const [clientRef] = useState(() => crypto.randomUUID());

  return (
    <form
      onSubmit={(e) => {
        // Not `action=`: that empties the form when the server refuses it.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="grid gap-4"
    >
      <input type="hidden" name="item" value={itemId} />
      <ClientRefInput value={clientRef} />
      <div className="grid gap-2">
        <Label htmlFor="qty">{t("qty", { unit })}</Label>
        <Input id="qty" name="qty" inputMode="decimal" autoComplete="off" required className="money h-12 text-base" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="cost">{t("costPerUnit")}</Label>
        <Input
          id="cost"
          name="cost"
          inputMode="decimal"
          autoComplete="off"
          required
          defaultValue={lastCost > 0 ? String(lastCost) : undefined}
          className="money h-12 text-base"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="batch">{t("batch")}</Label>
        <Input id="batch" name="batch" autoComplete="off" maxLength={60} aria-describedby="batch-hint" className="h-12 text-base" />
        <p id="batch-hint" className="text-sm text-muted-foreground">
          {t("batchHint")}
        </p>
      </div>
      {suppliers.length > 0 ? (
        <div className="grid gap-2">
          <Label htmlFor="supplier">{t("onCreditFrom")}</Label>
          <select id="supplier" name="supplier" defaultValue="" aria-describedby="supplier-hint" className="h-12 rounded-md border border-input bg-card px-3 text-base">
            <option value="">{t("notOnCredit")}</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <p id="supplier-hint" className="text-sm text-muted-foreground">
            {t("onCreditHint")}
          </p>
        </div>
      ) : null}
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {t("receive")}
      </Button>
    </form>
  );
}
