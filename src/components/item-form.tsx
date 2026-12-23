"use client";

import { typedNumber } from "@/lib/galmee/typed-number";
import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { createItem, editItem } from "@/actions/items";
import { MarginLine } from "@/components/margin-line";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { steady } from "@/lib/galmee/steady";

const TEXT_FIELDS = [
  { name: "nameEn", key: "nameEn", required: true, lang: "en" },
  { name: "nameAm", key: "nameAm", required: false, lang: "am" },
  { name: "nameOm", key: "nameOm", required: false, lang: "om" },
] as const;

const NUMBER_FIELDS = [
  { name: "price", key: "price", required: true },
  { name: "cost", key: "cost", required: true },
  { name: "reorderLevel", key: "reorderLevel", required: false },
] as const;

export type ItemFormValues = {
  id: string;
  nameEn: string;
  nameAm: string;
  nameOm: string;
  unit: string;
  price: number;
  cost: number;
  reorderLevel: number;
  /** The unit cannot change while goods are counted in it. */
  unitLocked: boolean;
};

const amount = (text: string) => typedNumber(text) ?? Number.NaN;

/** Adds an item, or changes the one in `item`. */
export function ItemForm({ item }: { item?: ItemFormValues }) {
  const t = useTranslations("Items");
  const [state, formAction, pending] = useActionState(steady(item ? editItem : createItem), undefined);
  const [numbers, setNumbers] = useState({
    price: item ? String(item.price) : "",
    cost: item ? String(item.cost) : "",
    reorderLevel: String(item?.reorderLevel ?? 0),
  });

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        // Not `action={...}`: React would empty the form after a refused save.
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {item ? <input type="hidden" name="item" value={item.id} /> : null}
      {TEXT_FIELDS.map((f) => (
        <div key={f.name} className="grid gap-2">
          <Label htmlFor={f.name}>{t(f.key)}</Label>
          <Input id={f.name} name={f.name} defaultValue={item?.[f.name]} lang={f.lang} required={f.required} maxLength={120} autoComplete="off" className="h-12 text-base" />
        </div>
      ))}
      <div className="grid gap-2">
        <Label htmlFor="unit">{t("unit")}</Label>
        <Input id="unit" name="unit" defaultValue={item?.unit} readOnly={item?.unitLocked} required maxLength={20} autoComplete="off" aria-describedby="unit-hint" className="h-12 text-base read-only:bg-muted read-only:text-muted-foreground" />
        <p id="unit-hint" className="text-sm text-muted-foreground">
          {t(item?.unitLocked ? "unitLocked" : "unitHint")}
        </p>
      </div>
      {NUMBER_FIELDS.map((f) => (
        <div key={f.name} className="grid gap-2">
          <Label htmlFor={f.name}>{t(f.key)}</Label>
          <Input
            id={f.name}
            name={f.name}
            inputMode="decimal"
            required={f.required}
            value={numbers[f.name]}
            onChange={(e) => setNumbers((n) => ({ ...n, [f.name]: e.target.value }))}
            autoComplete="off"
            className="money h-12 text-base"
          />
          {f.name === "cost" ? <MarginLine price={amount(numbers.price)} cost={amount(numbers.cost)} /> : null}
        </div>
      ))}
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
        {t(item ? "saveChanges" : "saveItem")}
      </Button>
    </form>
  );
}
