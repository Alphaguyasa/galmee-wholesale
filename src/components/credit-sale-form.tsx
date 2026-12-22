"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CloudOff, Gauge, Plus, Repeat2, Trash2, TriangleAlert } from "lucide-react";
import { giveOnCredit, type SaleFormState } from "@/actions/sales";
import { EthDateFields } from "@/components/galmee/period-picker";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { fieldsToDay } from "@/lib/galmee/period-picker";
import { addisToday, shiftIsoDay } from "@/lib/daily-cash";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { balanceAboveCeiling } from "@/lib/credit-ceiling";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr, formatQty } from "@/lib/money";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { useBilling } from "@/lib/galmee/use-billing";
import { getOffline } from "@/lib/offline";

export type SaleItemOption = { id: string; name: string; unit: string; price: number; onHand: number };

type Line = { key: number; item: string; qty: string };

const METHODS = [
  { value: "cash", key: "methodCash" },
  { value: "telebirr", key: "methodTelebirr" },
  { value: "cbe_birr", key: "methodCbe" },
  { value: "bank", key: "methodBank" },
  { value: "other", key: "methodOther" },
] as const;

const MAX_LINES = 30;

function toNumber(value: string): number {
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function CreditSaleForm({
  customerId,
  clientRef,
  items,
  balance = 0,
  ceiling = null,
  last = null,
}: {
  customerId: string;
  clientRef: string;
  items: SaleItemOption[];
  /** What the shop owes now, and its suggested ceiling (null when there is no suggestion). */
  balance?: number;
  ceiling?: number | null;
  /** The shop's last sale: the lines that can be sold again now and the names of what is out of stock. */
  last?: { date: string; lines: { item: string; qty: number }[]; missing: string[] } | null;
}) {
  const t = useTranslations("Sales");
  const tc = useTranslations("Customers");
  const locale = useLocale() as AppLocale;
  const { locked } = useBilling();
  const [lines, setLines] = useState<Line[]>([{ key: 0, item: "", qty: "" }]);
  const [paid, setPaid] = useState("");
  const [due, setDue] = useState("");
  const [queued, setQueued] = useState<number | null>(null);

  const [repeated, setRepeated] = useState(false);

  const byId = new Map(items.map((i) => [i.id, i]));

  const filled = lines.filter((l) => l.item && toNumber(l.qty) > 0);
  // Display only: the database recomputes the total from its own prices.
  const total = filled.reduce((sum, l) => sum + toNumber(l.qty) * (byId.get(l.item)?.price ?? 0), 0);
  const onCredit = Math.max(0, total - toNumber(paid));
  const above = balanceAboveCeiling(balance, onCredit, ceiling);

  /**
   * No network (or older entries still waiting): the sale waits on this phone with the
   * same client_ref, so if the server did get an earlier try it is recorded only once.
   * Prices are the list prices this screen was given; the database checks them again.
   */
  async function queueSale(formData: FormData): Promise<SaleFormState> {
    const chosen = filled.map((l) => ({ item_id: l.item, qty: toNumber(l.qty), price: byId.get(l.item)?.price ?? 0 }));
    const paidNow = toNumber(paid);
    if (chosen.length === 0) return { error: "errorLines" };
    if (paidNow > total) return { error: "errorPaidTooMuch" };
    const method = String(formData.get("method") ?? "cash");
    const { engine } = getOffline();
    let result;
    try {
      result = await engine.callOrQueue("wh_record_credit_sale", {
        p_lines: chosen,
        p_customer: customerId,
        p_paid: paidNow,
        p_method: METHODS.some((m) => m.value === method) ? method : "cash",
        p_client_ref: clientRef,
        p_due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null,
        p_override: false,
        p_reason: null,
      });
    } catch (e) {
      if (e instanceof QueueClosedError) return { error: "errorLocked" };
      throw e;
    }
    if (result.status === "queued") {
      setQueued(onCredit);
      return undefined;
    }
    // Back online after all: the normal path gives the receipt and the limit override.
    return giveOnCredit(undefined, formData);
  }

  const [state, formAction, pending] = useActionState(async (prev: SaleFormState, formData: FormData) => {
    const { engine } = getOffline();
    if (!navigator.onLine || engine.getState().pending > 0) return queueSale(formData);
    try {
      return await giveOnCredit(prev, formData);
    } catch (e) {
      // A dropped connection fails the request itself; anything else (the redirect to the receipt included) goes on.
      if (e instanceof TypeError || !navigator.onLine) return queueSale(formData);
      throw e;
    }
  }, undefined);

  function update(key: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  if (queued !== null) {
    return (
      <div className="grid gap-4">
        <p role="status" className="flex items-start gap-2 rounded-md border border-warn p-3">
          <CloudOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
          {t("saleQueued", { amount: formatBirr(queued, locale) })}
        </p>
        <Button asChild size="lg" variant="outline">
          <Link href={`/customers/${customerId}`}>{tc("back")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-5">
      <input type="hidden" name="customer" value={customerId} />
      <input type="hidden" name="clientRef" value={clientRef} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(filled.map((l) => ({ item: l.item, qty: toNumber(l.qty) })))}
      />

      <fieldset className="grid gap-3">
        <legend className="mb-2 text-lg font-bold">{t("items")}</legend>
        {last && !repeated && filled.length === 0 && last.lines.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-auto min-h-12 whitespace-normal"
            onClick={() => {
              setLines(last.lines.slice(0, MAX_LINES).map((l, key) => ({ key, item: l.item, qty: String(l.qty) })));
              setRepeated(true);
            }}
          >
            <Repeat2 className="size-5 shrink-0" aria-hidden />
            {t("again", { date: last.date })}
          </Button>
        ) : null}
        {last && repeated && last.missing.length > 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t("againMissing", { names: last.missing.join(", ") })}
          </p>
        ) : null}
        {lines.map((line, index) => {
          const chosen = byId.get(line.item);
          const qty = toNumber(line.qty);
          const short = chosen !== undefined && qty > chosen.onHand;
          return (
            <div key={line.key} className="grid gap-2 rounded-md border border-border p-3">
              <Label htmlFor={`item-${line.key}`}>{t("itemN", { n: index + 1 })}</Label>
              <select
                id={`item-${line.key}`}
                value={line.item}
                onChange={(e) => update(line.key, { item: e.target.value })}
                className="h-12 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base"
              >
                <option value="">{t("chooseItem")}</option>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} · {formatBirr(i.price, locale)}
                  </option>
                ))}
              </select>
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
                  onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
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
          onClick={() => setLines((prev) => [...prev, { key: (prev.at(-1)?.key ?? 0) + 1, item: "", qty: "" }])}
        >
          <Plus className="size-5" aria-hidden />
          {t("addItem")}
        </Button>
      </fieldset>

      <div className="flex items-baseline justify-between gap-3 border-y py-3">
        <span className="font-bold">{t("total")}</span>
        <span className="money text-xl">{formatBirr(total, locale)}</span>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="paid">{t("paidNow")}</Label>
        <Input
          id="paid"
          name="paid"
          value={paid}
          onChange={(e) => setPaid(e.target.value)}
          inputMode="decimal"
          autoComplete="off"
          aria-describedby="paid-hint"
          className="money"
        />
        <p id="paid-hint" className="text-sm text-muted-foreground">
          {t("paidHint")}
        </p>
      </div>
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
      {/* Pay-back day in the Ethiopian calendar; the form sends the matching Gregorian day (or nothing). */}
      <div className="grid gap-2">
        <input type="hidden" name="due" value={due} />
        {due ? (
          <>
            <EthDateFields legend={t("due")} lang={locale} today={shiftIsoDay(addisToday(), 366)} value={isoToEth(due)} onChange={(e) => setDue(fieldsToDay(e))} />
            <p className="text-sm font-semibold">{formatEthiopianDate(due, locale)}</p>
            <Button type="button" variant="ghost" className="min-h-12 justify-self-start px-0 underline underline-offset-4" onClick={() => setDue("")}>
              {t("dueRemove")}
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm font-bold">{t("due")}</p>
            <p className="text-sm text-muted-foreground">{t("dueHint")}</p>
            <Button type="button" variant="outline" className="min-h-12 justify-self-start" onClick={() => setDue(shiftIsoDay(addisToday(), 7))}>
              {t("dueAdd")}
            </Button>
          </>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-3 rounded-md bg-muted p-3">
        <span className="font-bold">{t("onCredit")}</span>
        <span className={`money text-2xl ${onCredit > 0 ? "text-owed" : ""}`}>{formatBirr(onCredit, locale)}</span>
      </div>
      {above !== null && ceiling !== null ? (
        <p role="note" className="flex items-start gap-2 text-sm">
          <Gauge className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          {t("aboveCeiling", { after: formatBirr(above, locale), ceiling: formatBirr(ceiling, locale) })}
        </p>
      ) : null}

      {state?.error || locked ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {t(locked ? "errorLocked" : state!.error!)}
        </p>
      ) : null}

      {state?.canOverride ? (
        <fieldset className="grid gap-3 rounded-md border border-owed p-3">
          <legend className="px-1 font-bold text-owed">{t("overrideTitle")}</legend>
          <label className="flex min-h-12 items-center gap-3">
            <input type="checkbox" name="override" className="size-6 accent-owed" />
            {t("overrideConfirm")}
          </label>
          <div className="grid gap-2">
            <Label htmlFor="reason">{t("overrideReason")}</Label>
            <Input id="reason" name="reason" maxLength={300} autoComplete="off" />
          </div>
        </fieldset>
      ) : null}

      <Button type="submit" size="lg" disabled={pending || locked || filled.length === 0} aria-busy={pending}>
        {t("submit")}
      </Button>
    </form>
  );
}
