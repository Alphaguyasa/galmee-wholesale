"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { setItemVisible } from "@/actions/items";
import { Button } from "@/components/ui/button";
import { steady } from "@/lib/galmee/steady";

/** Hides an item no longer sold, or shows it again. Easy to undo, so no question first. */
export function ItemVisibility({ itemId, active, hasStock }: { itemId: string; active: boolean; hasStock: boolean }) {
  const t = useTranslations("Items");
  const [state, action, pending] = useActionState(steady(setItemVisible), undefined);

  return (
    <form action={action} className="grid justify-items-start gap-2 border-t pt-4">
      <input type="hidden" name="item" value={itemId} />
      <input type="hidden" name="active" value={active ? "0" : "1"} />
      {active ? <p className="text-sm text-muted-foreground">{t(hasStock ? "hideNeedsZero" : "hideHint")}</p> : null}
      {active && hasStock ? null : (
        <Button type="submit" variant={active ? "outline" : "default"} disabled={pending} aria-busy={pending} className="min-h-12">
          {t(active ? "hide" : "show")}
        </Button>
      )}
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {t(state.error)}
        </p>
      ) : null}
    </form>
  );
}
