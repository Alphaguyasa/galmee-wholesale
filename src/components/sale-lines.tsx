"use client";

import { typedNumber } from "@/lib/galmee/typed-number";
import { useLocale, useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { ItemPicker } from "@/components/item-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppLocale } from "@/i18n/routing";
import { unitPrice } from "@/lib/cash-sale";
import { Link } from "@/i18n/navigation";
import { formatBirr, formatQty } from "@/lib/money";
import { packsToOpen, type PackOf } from "@/lib/packs";

export type SaleItemOption = { id: string; name: string; unit: string; price: number; onHand: number; /** What it cost, for owner and managers only. */ cost?: number; /** Loose goods that come out of a pack: which one to open when they run short. */ pack?: PackOf };
export type SaleLine = { key: number; item: string; qty: string; /** A price agreed for this sale; empty for the list price. */ agreed?: string };

export const MAX_LINES = 30;

export function toNumber(value: string): number {
  return typedNumber(value, 3) ?? 0;
}

export const filledLines = (lines: readonly SaleLine[]) => lines.filter((l) => l.item && toNumber(l.qty) > 0);

/** Items and quantities of one sale: the same rows on credit and for cash. */
export function SaleLines({
  lines,
  items,
  mayAgree = false,
  buyer,
  onChange,
}: {
  lines: SaleLine[];
  items: SaleItemOption[];
  /** Owner and managers may sell at another price than the list says. */
  mayAgree?: boolean;
  /** The customer's id, or "cash": where to come back to after opening a pack. */
  buyer: string;
  onChange: (next: (prev: SaleLine[]) => SaleLine[]) => void;
}) {
  const t = useTranslations("Sales");
  const tp = useTranslations("Packs");
  const locale = useLocale() as AppLocale;
  const byId = new Map(items.map((i) => [i.id, i]));
  const update = (key: number, patch: Partial<SaleLine>) => onChange((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <>
      {lines.map((line, index) => {
        const chosen = byId.get(line.item);
        const qty = toNumber(line.qty);
        const price = chosen ? unitPrice(chosen.price, line.agreed, mayAgree) : 0;
        const short = chosen !== undefined && qty > chosen.onHand;
        return (
          <div key={line.key} className="grid gap-2 rounded-md border border-border p-3">
            <ItemPicker id={`item-${line.key}`} label={t("itemN", { n: index + 1 })} items={items} value={line.item} onChange={(item) => update(line.key, { item, agreed: undefined })} />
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
                {qty > 0 ? ` · ${formatBirr(qty * price, locale)}` : null}
              </p>
            ) : null}
            {chosen?.pack && short ? (
              <Link href={`/items/${chosen.pack.id}/pack?open=${packsToOpen(qty, chosen.onHand, chosen.pack)}&from=${buyer}`} prefetch={false} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-primary underline underline-offset-4">
                {tp("openForSale", { name: chosen.pack.name, qty: formatQty(chosen.pack.units), unit: chosen.unit })}
              </Link>
            ) : null}
            {chosen && mayAgree ? (
              line.agreed === undefined ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 justify-self-start px-0 text-sm underline underline-offset-4"
                  onClick={() => update(line.key, { agreed: "" })}
                >
                  {t("otherPrice", { price: formatBirr(chosen.price, locale) })}
                </Button>
              ) : (
                <div className="grid gap-1">
                  <Label htmlFor={`price-${line.key}`}>{t("agreedPrice", { unit: chosen.unit })}</Label>
                  <Input
                    id={`price-${line.key}`}
                    value={line.agreed}
                    onChange={(e) => update(line.key, { agreed: e.target.value })}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-describedby={`price-hint-${line.key}`}
                    className="money"
                  />
                  <p id={`price-hint-${line.key}`} className={`text-sm ${chosen.cost && price < chosen.cost ? "font-bold text-owed" : "text-muted-foreground"}`}>
                    {chosen.cost && price < chosen.cost
                      ? t("belowCost", { cost: formatBirr(chosen.cost, locale) })
                      : t("listPrice", { price: formatBirr(chosen.price, locale) })}
                  </p>
                </div>
              )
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
