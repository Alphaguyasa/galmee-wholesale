"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CloudOff, Gauge, Repeat2, TriangleAlert } from "lucide-react";
import { giveOnCredit, type SaleFormState } from "@/actions/sales";
import { EthDateFields } from "@/components/galmee/period-picker";
import { isoToEth } from "@/lib/galmee/eth-calendar";
import { fieldsToDay } from "@/lib/galmee/period-picker";
import { addisToday, shiftIsoDay } from "@/lib/daily-cash";
import { filledLines, MAX_LINES, SaleLines, toNumber, type SaleItemOption, type SaleLine } from "@/components/sale-lines";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link, useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { balanceAboveCeiling } from "@/lib/credit-ceiling";
import { cashSaleTotal, hasOpenLine, paidAtOnce, unitPrice } from "@/lib/cash-sale";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatBirr } from "@/lib/money";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { announce, isConnectionLoss, isOldPage } from "@/lib/galmee/steady";
import { useBilling } from "@/lib/galmee/use-billing";
import { getOffline } from "@/lib/offline";
import { clearDraft, readDraft, writeDraft } from "@/lib/sale-draft";

export const METHODS = [
  { value: "cash", key: "methodCash" },
  { value: "telebirr", key: "methodTelebirr" },
  { value: "cbe_birr", key: "methodCbe" },
  { value: "bank", key: "methodBank" },
  { value: "other", key: "methodOther" },
] as const;

export function CreditSaleForm({
  userId,
  customerId,
  items,
  balance = 0,
  ceiling = null,
  last = null,
  mayAgree = false,
}: {
  userId: string;
  customerId: string;
  items: SaleItemOption[];
  /** What the shop owes now, and its suggested ceiling (null when there is no suggestion). */
  balance?: number;
  /** Owner and managers may sell at another price than the list says. */
  mayAgree?: boolean;
  ceiling?: number | null;
  /** The shop's last sale: the lines that can be sold again now and the names of what is out of stock. */
  last?: { date: string; lines: { item: string; qty: number }[]; missing: string[] } | null;
}) {
  const t = useTranslations("Sales");
  const tc = useTranslations("Customers");
  const locale = useLocale() as AppLocale;
  const { locked } = useBilling();
  const router = useRouter();
  // Made here and never by the page: a page kept for use without a network is opened many times, and with a reference
  // baked into it the second sale would be taken for the first one sent again, and be lost.
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const [lines, setLines] = useState<SaleLine[]>([{ key: 0, item: "", qty: "" }]);
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState("cash");
  const [due, setDue] = useState("");
  // Carried on from this phone's memory after it was sent without an answer: the sale may be in the books already.
  const [unanswered, setUnanswered] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const [queued, setQueued] = useState<number | null>(null);

  const [repeated, setRepeated] = useState(false);

  const byId = new Map(items.map((i) => [i.id, i]));

  const filled = filledLines(lines);
  // Display only: the database recomputes the total from its own prices.
  const priceOf = (l: SaleLine) => unitPrice(byId.get(l.item)?.price ?? 0, l.agreed, mayAgree);
  const total = cashSaleTotal(filled.map((l) => ({ item: l.item, qty: toNumber(l.qty), price: priceOf(l) })));
  const onCredit = Math.max(0, total - (paidAtOnce(paid) ?? 0));
  const above = balanceAboveCeiling(balance, onCredit, ceiling);

  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => {
      if (!live) return;
      const draft = readDraft(userId, customerId, new Set(items.map((i) => i.id)));
      if (draft) {
        setLines(draft.lines.map((l, key) => ({ key, ...l })));
        setPaid(draft.paid ?? "");
        setDue(draft.due ?? "");
        if (METHODS.some((m) => m.value === draft.method)) setMethod(draft.method);
        setClientRef(draft.clientRef);
        setUnanswered(draft.sent);
      }
      setRemembered(true);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the form opens
  }, [userId, customerId]);

  /** A changed sale is another sale: under the old reference the server would answer with the one it has. */
  function change<T>(set: (value: T) => void) {
    return (value: T) => {
      if (unanswered) {
        setClientRef(crypto.randomUUID());
        setUnanswered(false);
      }
      set(value);
    };
  }

  /**
   * No network (or older entries still waiting): the sale waits on this phone with the
   * same client_ref, so if the server did get an earlier try it is recorded only once.
   * Prices are the list prices this screen was given; the database checks them again.
   */
  async function queueSale(formData: FormData): Promise<SaleFormState> {
    const chosen = filled.map((l) => ({ item_id: l.item, qty: toNumber(l.qty), price: priceOf(l) }));
    const paidNow = paidAtOnce(paid);
    if (chosen.length === 0) return { error: "errorLines" };
    if (paidNow === null) return { error: "errorPaid" };
    if (paidNow > total) return { error: "errorPaidTooMuch" };
    const { engine } = getOffline();
    let result;
    try {
      result = await engine.callOrQueue("wh_record_credit_sale", {
        p_lines: chosen,
        p_customer: customerId,
        p_paid: paidNow,
        p_method: method,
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
    // It went through after all: the receipt. A refusal goes the normal way, which words it and offers the limit override.
    if (result.status === "ok") {
      router.push(`/customers/${customerId}/sales/${String(result.data)}?new=1`);
      return undefined;
    }
    try {
      return await giveOnCredit(undefined, formData);
    } catch (e) {
      if (!isOldPage(e) && !isConnectionLoss(e)) throw e;
      announce(isOldPage(e) ? "old" : "unsure");
      return undefined;
    }
  }

  const [state, formAction, pending] = useActionState(async (prev: SaleFormState, formData: FormData) => {
    if (hasOpenLine(lines)) return { error: "errorLines" };
    formData.set("clientRef", clientRef);
    const { engine } = getOffline();
    if (!navigator.onLine || engine.getState().pending > 0) return queueSale(formData);
    try {
      return await giveOnCredit(prev, formData);
    } catch (e) {
      // The connection broke, or this page is older than the app; anything else (the redirect to the receipt included) goes on.
      if (isConnectionLoss(e) || isOldPage(e) || !navigator.onLine) return queueSale(formData);
      throw e;
    }
  }, undefined);

  // Forgotten on the receipt (ForgetDraft), or here once the sale waits in the queue.
  useEffect(() => {
    if (!remembered) return;
    if (queued !== null) return clearDraft(userId, customerId);
    writeDraft(userId, customerId, { lines: lines.map(({ item, qty, agreed }) => ({ item, qty, agreed })), method, clientRef, sent: unanswered || pending, paid, due });
  }, [remembered, queued, userId, customerId, lines, method, clientRef, unanswered, pending, paid, due]);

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
    // Not `action=`: that empties the form after every answer, and the way of paying went back to cash after a refusal.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="grid gap-5"
    >
      <input type="hidden" name="customer" value={customerId} />
      <input
        type="hidden"
        name="lines"
        value={JSON.stringify(filled.map((l) => ({ item: l.item, qty: toNumber(l.qty), ...(priceOf(l) !== byId.get(l.item)?.price ? { price: priceOf(l) } : {}) })))}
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
        <SaleLines lines={lines} items={items} mayAgree={mayAgree} buyer={customerId} onChange={change(setLines)} />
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
          onChange={(e) => change(setPaid)(e.target.value)}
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
        <select id="method" name="method" value={method} onChange={(e) => change(setMethod)(e.target.value)} className="h-12 rounded-md border border-input bg-card px-3 text-base">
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
            <EthDateFields legend={t("due")} lang={locale} today={shiftIsoDay(addisToday(), 366)} value={isoToEth(due)} onChange={(e) => change(setDue)(fieldsToDay(e))} />
            <p className="text-sm font-semibold">{formatEthiopianDate(due, locale)}</p>
            <Button type="button" variant="ghost" className="min-h-12 justify-self-start px-0 underline underline-offset-4" onClick={() => change(setDue)("")}>
              {t("dueRemove")}
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm font-bold">{t("due")}</p>
            <p className="text-sm text-muted-foreground">{t("dueHint")}</p>
            <Button type="button" variant="outline" className="min-h-12 justify-self-start" onClick={() => change(setDue)(shiftIsoDay(addisToday(), 7))}>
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

      {unanswered && !state?.error ? (
        <p role="status" className="flex items-start gap-2 rounded-md border border-warn p-3">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
          {t("unanswered")}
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
