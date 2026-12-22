"use client";

import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Search, TriangleAlert } from "lucide-react";
import { savePrices } from "@/actions/items";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { useBilling } from "@/lib/galmee/use-billing";
import { formatBirr } from "@/lib/money";
import type { CheckedItem, PriceKind } from "@/lib/price-check";
import { movePrice, parsePercent, PRICE_BATCH, priceKey, readDraft, type PriceDraft } from "@/lib/price-change";

type Notice = { tone: "ok" | "bad"; text: string };

/** Nothing is saved until "Save"; each price is saved only if it is still the one shown here. */
export function ChangePrices({ items }: { items: CheckedItem[] }) {
  const t = useTranslations("ChangePrices");
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const { locked } = useBilling();
  const [kind, setKind] = useState<PriceKind>("retail");
  const [query, setQuery] = useState("");
  const [percent, setPercent] = useState("");
  const [draft, setDraft] = useState<PriceDraft>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, startTransition] = useTransition();

  const priced = useMemo(() => items.filter((i) => kind === "retail" || i.wholesale !== null), [items, kind]);
  const needle = query.trim().toLowerCase();
  const shown = needle ? priced.filter((i) => i.name.toLowerCase().includes(needle)) : priced;
  const summary = useMemo(() => readDraft(items, draft), [items, draft]);
  const below = new Set(summary.belowCost);
  const wrong = new Set(summary.wrong);
  const current = (i: CheckedItem) => (kind === "retail" ? i.retail : (i.wholesale ?? 0));

  function move() {
    const p = parsePercent(percent);
    if (p === null) return setNotice({ tone: "bad", text: t("errorPercent") });
    const next = { ...draft };
    for (const i of shown) {
      const to = movePrice(current(i), p);
      if (to !== null) next[priceKey(i.id, kind)] = String(to);
    }
    setDraft(next);
    setNotice(null);
  }

  function save() {
    if (summary.wrong.length > 0) return setNotice({ tone: "bad", text: t("errorPrice") });
    setNotice(null);
    startTransition(async () => {
      const left = { ...draft };
      let saved = 0;
      let changed = 0;
      let failed = 0;
      let refused: string | null = null;
      for (let at = 0; at < summary.changes.length && !refused; at += PRICE_BATCH) {
        const batch = summary.changes.slice(at, at + PRICE_BATCH);
        const result = await savePrices(batch.map((c) => ({ item: c.id, kind: c.kind, shown: c.shown, price: c.price }))).catch(() => null);
        if (!result) refused = "errorSave";
        else if (!result.ok) refused = result.error;
        else
          result.outcomes.forEach((o, n) => {
            if (o === "ok") {
              saved += 1;
              delete left[priceKey(batch[n].id, batch[n].kind)];
            } else if (o === "changed") changed += 1;
            else failed += 1;
          });
      }
      const parts = [
        saved > 0 ? t("saved", { count: saved }) : null,
        changed > 0 ? t("someChanged", { count: changed }) : null,
        failed > 0 ? t("someFailed", { count: failed }) : null,
        refused ? t(refused) : null,
      ].filter(Boolean);
      setNotice({ tone: changed || failed || refused ? "bad" : "ok", text: parts.join(" ") });
      // With the fresh prices, so a saved row never flashes as a change again.
      startTransition(() => {
        setDraft(left);
        router.refresh();
      });
    });
  }

  return (
    <div className="grid gap-4">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="sr-only">{t("which")}</legend>
        {(["retail", "wholesale"] as const).map((k) => (
          <label key={k} className="flex min-h-12 cursor-pointer items-center gap-2 rounded-md border bg-card px-3 py-2 has-[:checked]:border-primary has-[:checked]:bg-accent">
            <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} className="size-5 shrink-0 accent-primary" />
            {t(k)}
          </label>
        ))}
      </fieldset>

      <div className="relative">
        <label htmlFor="price-search" className="sr-only">
          {t("search")}
        </label>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input id="price-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} autoComplete="off" className="h-12 bg-card pl-10 text-base" />
      </div>

      <div className="grid gap-2 rounded-md border bg-card p-3">
        <Label htmlFor="percent">{t("percent", { count: shown.length })}</Label>
        <div className="flex gap-2">
          <Input id="percent" value={percent} onChange={(e) => setPercent(e.target.value)} autoComplete="off" aria-describedby="percent-hint" className="money h-12 w-24 text-base" />
          <Button type="button" variant="outline" size="lg" onClick={move} disabled={shown.length === 0}>
            {t("apply")}
          </Button>
        </div>
        <p id="percent-hint" className="text-sm text-muted-foreground">
          {t("percentHint")}
        </p>
      </div>

      {shown.length === 0 ? (
        <p role="status">{needle ? t("noMatch") : t("noWholesale")}</p>
      ) : (
        <ul className="divide-y rounded-md border bg-card">
          {shown.map((i) => {
            const key = priceKey(i.id, kind);
            return (
              <li key={key} className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-3 p-3">
                <Label htmlFor={key} className="grid gap-0.5">
                  <span className="font-bold break-words">{i.name}</span>
                  <span className="num text-sm font-normal text-muted-foreground">{t("now", { amount: formatBirr(current(i), locale), unit: i.unit })}</span>
                  {i.cost > 0 ? <span className="num text-sm font-normal text-muted-foreground">{t("cost", { amount: formatBirr(i.cost, locale) })}</span> : null}
                  {below.has(key) ? (
                    <span className="flex items-center gap-1 text-sm font-semibold text-owed">
                      <TriangleAlert className="size-4 shrink-0" aria-hidden />
                      {t("belowCost")}
                    </span>
                  ) : null}
                </Label>
                <Input
                  id={key}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={String(current(i))}
                  value={draft[key] ?? ""}
                  aria-invalid={wrong.has(key) || undefined}
                  onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                  className="money h-12 text-right text-base"
                />
              </li>
            );
          })}
        </ul>
      )}

      {notice || locked ? (
        <p role={notice?.tone === "ok" && !locked ? "status" : "alert"} className={notice?.tone === "ok" && !locked ? "font-semibold text-paid" : "font-semibold text-destructive"}>
          {locked ? t("errorLocked") : notice?.text}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="lg" onClick={save} disabled={pending || locked || summary.changes.length + summary.wrong.length === 0} aria-busy={pending}>
          {pending ? t("saving") : t("save", { count: summary.changes.length })}
        </Button>
        {Object.values(draft).some((v) => v.trim() !== "") ? (
          <Button type="button" size="lg" variant="ghost" disabled={pending} onClick={() => setDraft({})}>
            {t("clear")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
