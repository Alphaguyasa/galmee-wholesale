"use client";

import { useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CloudOff, TriangleAlert } from "lucide-react";
import { sellForCash } from "@/actions/sales";
import { METHODS } from "@/components/credit-sale-form";
import { CashGiven } from "@/components/galmee/cash-given";
import { filledLines, SaleLines, toNumber, type SaleItemOption, type SaleLine } from "@/components/sale-lines";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { cashSaleArgs, cashSaleTotal, hasOpenLine, unitPrice } from "@/lib/cash-sale";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { useBilling } from "@/lib/galmee/use-billing";
import { formatBirr } from "@/lib/money";
import { getOffline } from "@/lib/offline";
import { clearDraft, readDraft, writeDraft } from "@/lib/sale-draft";

const EMPTY: SaleLine[] = [{ key: 0, item: "", qty: "" }];

/** Goods sold to somebody who pays at once: no name, no credit, the stock and the day's cash are right. */
export function CashSaleForm({ userId, items, mayAgree = false }: { userId: string; items: SaleItemOption[]; mayAgree?: boolean }) {
  const t = useTranslations("CashSale");
  const ts = useTranslations("Sales");
  const tc = useTranslations("Customers");
  const locale = useLocale() as AppLocale;
  const router = useRouter();
  const { locked } = useBilling();
  const [lines, setLines] = useState<SaleLine[]>(EMPTY);
  const [method, setMethod] = useState<(typeof METHODS)[number]["value"]>("cash");
  // Made here, never by the page: a kept page is opened many times without a network.
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  // Sent and no answer: it goes again as it is, under the same reference.
  const [unanswered, setUnanswered] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const [message, setMessage] = useState<{ tone: "queued" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const byId = new Map(items.map((i) => [i.id, i]));
  const filled = filledLines(lines);
  const priced = filled.map((l) => ({ item: l.item, qty: toNumber(l.qty), price: unitPrice(byId.get(l.item)?.price ?? 0, l.agreed, mayAgree) }));
  const total = Math.round(cashSaleTotal(priced) * 100) / 100;

  useEffect(() => {
    let live = true;
    void Promise.resolve().then(() => {
      if (!live) return;
      const draft = readDraft(userId, "cash", new Set(items.map((i) => i.id)));
      if (draft) {
        setLines(draft.lines.map((l, key) => ({ key, ...l })));
        const kept = METHODS.find((m) => m.value === draft.method);
        if (kept) setMethod(kept.value);
        setClientRef(draft.clientRef);
        setUnanswered(draft.sent);
        if (draft.sent) setMessage({ tone: "error", text: t("unanswered") });
      }
      setRemembered(true);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the form opens
  }, [userId]);

  useEffect(() => {
    if (!remembered) return;
    writeDraft(userId, "cash", { lines: lines.map(({ item, qty, agreed }) => ({ item, qty, agreed })), method, clientRef, sent: unanswered || pending });
  }, [remembered, userId, lines, method, clientRef, unanswered, pending]);

  function reset() {
    clearDraft(userId, "cash");
    setLines(EMPTY);
    setMethod("cash");
    setClientRef(crypto.randomUUID());
    setUnanswered(false);
  }

  function submit() {
    setMessage(null);
    if (priced.length === 0 || hasOpenLine(lines)) return setMessage({ tone: "error", text: ts("errorLines") });
    startTransition(async () => {
      const { engine } = getOffline();
      const wait = async () => {
        try {
          const r = await engine.callOrQueue("record_sale", cashSaleArgs({ clientRef, method, lines: priced }));
          if (r.status === "rejected") {
            const key = r.error.message.startsWith("insufficient_stock") ? "errorNoStock" : r.error.message === "price_mismatch" ? "errorItem" : "errorSave";
            setUnanswered(false);
            return setMessage({ tone: "error", text: ts(key) });
          }
          reset();
          if (r.status === "ok") return router.push(`/cash/sales/${String(r.data)}?new=1`);
          setMessage({ tone: "queued", text: t("queued", { amount: formatBirr(total, locale) }) });
        } catch (e) {
          setMessage({ tone: "error", text: ts(e instanceof QueueClosedError ? "errorLocked" : "errorSave") });
        }
      };
      // No network, or older records still waiting: this one waits behind them, in order.
      if (!navigator.onLine || engine.getState().pending > 0) return wait();
      let result;
      try {
        result = await sellForCash({ clientRef, method, lines: priced.map(({ item, qty, price }) => ({ item, qty, ...(price !== byId.get(item)?.price ? { price } : {}) })) });
      } catch {
        return wait(); // no answer: the same reference goes into the queue, so it cannot be booked twice
      }
      if ("saleId" in result) {
        reset();
        router.push(`/cash/sales/${result.saleId}?new=1`);
        return;
      }
      setUnanswered(result.error === "errorSave");
      setMessage({ tone: "error", text: ts(result.error) });
    });
  }

  return (
    <div className="grid gap-5">
      <fieldset className="grid gap-3" disabled={unanswered || pending}>
        <legend className="mb-2 text-lg font-bold">{ts("items")}</legend>
        <SaleLines lines={lines} items={items} mayAgree={mayAgree} buyer="cash" onChange={setLines} />
      </fieldset>

      <div className="flex items-baseline justify-between gap-3 border-y py-3">
        <span className="font-bold">{ts("total")}</span>
        <span className="money text-2xl">{formatBirr(total, locale)}</span>
      </div>

      <fieldset className="grid gap-2" disabled={unanswered || pending}>
        <legend className="mb-2 text-sm font-medium">{tc("method")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((m) => (
            <label
              key={m.value}
              className="flex h-12 items-center justify-center rounded-md border bg-card text-sm has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
            >
              <input type="radio" name="method" value={m.value} checked={method === m.value} onChange={() => setMethod(m.value)} className="sr-only" />
              {tc(m.key)}
            </label>
          ))}
        </div>
      </fieldset>

      {method === "cash" && total > 0 ? <CashGiven key={clientRef} total={total} lang={locale} birr={(n) => formatBirr(n, locale)} /> : null}

      <div aria-live="polite" className="empty:hidden">
        {locked || message?.tone === "error" ? (
          <p className="flex items-start gap-2 text-destructive">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
            {locked ? ts("errorLocked") : message!.text}
          </p>
        ) : message ? (
          <p className="flex items-start gap-2 rounded-md border border-warn p-3">
            <CloudOff className="mt-0.5 size-5 shrink-0 text-warn" aria-hidden />
            {message.text}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
        <Button type="button" size="lg" variant="outline" className="h-auto min-h-12 whitespace-normal" disabled={pending || filled.length === 0} onClick={() => { reset(); setMessage(null); }}>
          {t("clear")}
        </Button>
        <Button type="button" size="lg" className="h-auto min-h-12 whitespace-normal" disabled={pending || locked || filled.length === 0} aria-busy={pending} onClick={submit}>
          {t("submit")}
        </Button>
      </div>
    </div>
  );
}
