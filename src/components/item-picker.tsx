"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AppLocale } from "@/i18n/routing";
import { pickRows, SEARCH_FROM } from "@/lib/item-search";
import { formatBirr } from "@/lib/money";

type Option = { id: string; name: string; price: number };

/** The item of one sale line. A long list is narrowed by typing a few words of the name. */
export function ItemPicker({ id, label, items, value, onChange }: { id: string; label: string; items: readonly Option[]; value: string; onChange: (item: string) => void }) {
  const t = useTranslations("Sales");
  const locale = useLocale() as AppLocale;
  const [typed, setTyped] = useState("");
  const select = useRef<HTMLSelectElement>(null);
  const searchable = items.length >= SEARCH_FROM;
  const { shown, count } = pickRows(items, searchable ? typed : "", value);

  return (
    <>
      <Label htmlFor={id}>{label}</Label>
      {searchable ? (
        <Input
          type="search"
          aria-label={t("itemSearch")}
          aria-controls={id}
          placeholder={t("itemSearch")}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          // Enter goes to the list instead of sending the sale; with one match it takes that one.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (count === 1) onChange(shown[shown.length - 1].id);
            select.current?.focus();
          }}
          autoComplete="off"
          enterKeyHint="next"
          className="h-12"
        />
      ) : null}
      <select ref={select} id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-12 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base">
        <option value="">{t("chooseItem")}</option>
        {shown.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name} · {formatBirr(i.price, locale)}
          </option>
        ))}
      </select>
      {searchable && !value ? (
        <p role="status" className="text-sm text-muted-foreground">
          {count === 0 ? t("itemNone") : count > shown.length ? t("itemMore", { shown: shown.length, count }) : t("itemFound", { count })}
        </p>
      ) : null}
    </>
  );
}
