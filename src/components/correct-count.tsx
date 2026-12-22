"use client";

import { startTransition, useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { saveCount, type ItemActionState } from "@/actions/items";
import { Sheet } from "@/components/galmee/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseQty } from "@/lib/item-book";
import { formatQty } from "@/lib/money";

/** One delivery's count, set to what is really there (more or less than the book). */
export function CorrectCount({ itemId, batchId, qty, unit, label }: { itemId: string; batchId: string; qty: number; unit: string; label: string }) {
  const t = useTranslations("Items");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const [state, action, pending] = useActionState(async (prev: ItemActionState, data: FormData): Promise<ItemActionState> => {
    const result = await saveCount(prev, data).catch((): ItemActionState => ({ error: "errorEditSave" }));
    if (result?.ok) setOpen(false);
    return result;
  }, undefined);
  const found = parseQty(text);
  const diff = found === null ? 0 : Math.round((found - qty) * 1000) / 1000;
  const error = touched ? undefined : state?.error;

  return (
    <div className="grid justify-items-start gap-1">
      <Button
        type="button"
        variant="outline"
        className="min-h-12"
        aria-label={`${t("countFix")}: ${label}`}
        onClick={() => {
          setText("");
          setTouched(true);
          setOpen(true);
        }}
      >
        {t("countFix")}
      </Button>
      <p role="status" className={state?.ok && !open ? "text-sm font-semibold text-money-in" : "sr-only"}>
        {state?.ok && !open ? t("countSaved") : ""}
      </p>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("countTitle")} closeLabel={t("close")}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            data.set("found", found === null ? "" : String(found));
            setTouched(false);
            startTransition(() => action(data));
          }}
        >
          <input type="hidden" name="item" value={itemId} />
          <input type="hidden" name="batch" value={batchId} />
          <input type="hidden" name="book" value={qty} />
          <div className="grid gap-0.5">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="money font-bold">{t("countBook", { qty: formatQty(qty), unit })}</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`found-${batchId}`}>{t("countFound", { unit })}</Label>
            <Input
              id={`found-${batchId}`}
              name="found"
              inputMode="decimal"
              autoComplete="off"
              maxLength={11}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setTouched(true);
              }}
              aria-describedby={`diff-${batchId}`}
              className="money h-12 text-base"
            />
            <p id={`diff-${batchId}`} className="money min-h-5 text-sm text-muted-foreground">
              {diff > 0 ? t("countMore", { qty: formatQty(diff) }) : diff < 0 ? t("countLess", { qty: formatQty(-diff) }) : ""}
            </p>
          </div>
          <p className="text-sm text-muted-foreground">{t("countHint")}</p>
          <p aria-live="polite" className={error ? "text-sm text-destructive" : "sr-only"}>
            {error ? t(error) : ""}
          </p>
          <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
            {t("countSave")}
          </Button>
        </form>
      </Sheet>
    </div>
  );
}
