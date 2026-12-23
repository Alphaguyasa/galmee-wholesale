"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { saveWholesalePrice } from "@/actions/items";
import { KeptForm } from "@/components/galmee/kept-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { steady } from "@/lib/galmee/steady";

export function WholesalePriceForm({ itemId, unit, current }: { itemId: string; unit: string; current: number | null }) {
  const t = useTranslations("Items");
  const [state, formAction, pending] = useActionState(steady(saveWholesalePrice), undefined);

  return (
    <KeptForm action={formAction} className="grid gap-4">
      <input type="hidden" name="item" value={itemId} />
      <div className="grid gap-2">
        <Label htmlFor="wholesale">{t("wholesalePer", { unit })}</Label>
        <Input
          id="wholesale"
          name="wholesale"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={current !== null ? String(current) : undefined}
          aria-describedby="wholesale-hint"
          className="money h-12 text-base"
        />
        <p id="wholesale-hint" className="text-sm text-muted-foreground">
          {t("wholesaleHint")}
        </p>
      </div>
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {t("wholesaleSave")}
      </Button>
    </KeptForm>
  );
}
