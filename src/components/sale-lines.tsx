"use client";

import { useLocale, useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { ItemPicker } from "@/components/item-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppLocale } from "@/i18n/routing";
import { formatBirr, formatQty } from "@/lib/money";

export type SaleItemOption = { id: string; name: string; unit: string; price: number; onHand: number };
export type SaleLine = { key: number; item: string; qty: string };

export const MAX_LINES = 30;

export function toNumber(value: string): number {
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const filledLines = (lines: readonly SaleLine[]) => lines.filter((l) => l.item && toNumber(l.qty) > 0);

/** Items and quantities of one sale: the same rows on credit and for cash. */
export function SaleLines({
  lines,
  items,
  onChange,
}: {
  lines: SaleLine[];
  items: SaleItemOption[];
  onChange: (next: (prev: SaleLine[]) => SaleLine[]) => void;
}) {
  const t = useTranslations("Sales");
  const locale = useLocale() as AppLocale;
  const byId = new Map(items.map((i) => [i.id, i]));
  const update = (key: number, patch: Partial<SaleLine>) => onChange((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <>
      {lines.map((line, index) => {
        const chosen = byId.get(line.item);
        const qty = toNumber(line.qty);
        const short = chosen !== undefined && qty > chosen.onHand;
        return (
          <div key={line.key} className="grid gap-2 rounded-md border border-border p-3">
            <ItemPicker id={`item-${line.key}`} label={t("itemN", { n: index + 1 })} items={items} value={line.item} onChange={(item) => update(line.key, { item })} />
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <div className="grid gap-1">
                <Label htmlFor={`qty-${line.key}`}>{chosen ? t("qtyUnit", { unit: chosen.unit }) : t("qty")}</Label>
                <Input
                  id={`qty-${line.key}`}
                  value={line.qty}
                  onChange={(e) => update(line.key, { qty: e.target.value })}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={short || undefined}
                  aria-describedby={chosen ? `stock-${line.key}` : undefined}
                  className="money"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="size-12 p-0"
                aria-label={t("removeItem", { n: index + 1 })}
                disabled={lines.length === 1}
                onClick={() => onChange((prev) => prev.filter((l) => l.key !== line.key))}
              >
                <Trash2 className="size-5" aria-hidden />
              </Button>
            </div>
            {chosen ? (
              <p id={`stock-${line.key}`} className={`text-sm ${short ? "text-owed" : "text-muted-foreground"}`}>
                {t("inStock", { qty: formatQty(chosen.onHand), unit: chosen.unit })}
                {qty > 0 ? ` · ${formatBirr(qty * chosen.price, locale)}` : null}
              </p>
            ) : null}
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={lines.length >= MAX_LINES}
        onClick={() => onChange((prev) => [...prev, { key: Math.max(-1, ...prev.map((l) => l.key)) + 1, item: "", qty: "" }])}
      >
        <Plus className="size-5" aria-hidden />
        {t("addItem")}
      </Button>
    </>
  );
}
