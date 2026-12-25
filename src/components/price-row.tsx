"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { changePrice } from "@/actions/items";
import { BirrInput } from "@/components/galmee/birr-input";
import { MarginLine } from "@/components/margin-line";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { formatBirr, parseBirrAmount } from "@/lib/money";
import type { PriceProblem } from "@/lib/price-check";

/** One price that needs a look: what is wrong, the suggested price in one tap, and a field for another. */
export function PriceRow({ problem }: { problem: PriceProblem }) {
  const { id, name, kind, cost, suggested } = problem;
  const t = useTranslations("PriceCheck");
  const locale = useLocale() as AppLocale;
  const [current, setCurrent] = useState(problem.price);
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    const price = parseBirrAmount(text);
    setSaved(false);
    if (price === null) return setError("errorPrice");
    setError(null);
    startTransition(async () => {
      const result = await changePrice({ item: id, kind, shown: current, price }).catch(() => "errorSave");
      if (result !== null) return setError(result);
      setCurrent(price);
      setText("");
      setSaved(true);
    });
  }

  return (
    <li className="grid gap-2 p-3">
      <div className="grid gap-0.5">
        <Link href={`/items/${id}`} prefetch={false} className="-my-1.5 w-fit py-1.5 font-bold break-words text-primary underline-offset-4 hover:underline">
          {name}
        </Link>
        <p className="money text-sm text-muted-foreground">{t("cost", { amount: formatBirr(cost, locale) })}</p>
        {current > 0 ? (
          <>
            <p className="money text-sm">{t(kind === "wholesale" ? "nowWholesale" : "nowRetail", { amount: formatBirr(current, locale) })}</p>
            <MarginLine price={current} cost={cost} />
          </>
        ) : (
          <p className="text-sm font-semibold text-owed">{t("noPrice")}</p>
        )}
      </div>
      <form onSubmit={save} className="flex flex-wrap items-start gap-2">
        {suggested !== null && !saved ? (
          <Button type="button" variant="outline" className="money min-h-12" onClick={() => setText(String(suggested))}>
            {t("use", { amount: formatBirr(suggested, locale) })}
          </Button>
        ) : null}
        <div className="min-w-32 flex-1">
          <BirrInput
            unitLabel={locale === "am" ? "ብር" : "ETB"}
            className="h-12"
            aria-label={t(kind === "wholesale" ? "newWholesale" : "newRetail", { name })}
            value={text}
            maxLength={14}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
          />
        </div>
        <Button type="submit" disabled={pending} aria-busy={pending} className="min-h-12">
          {t("save")}
        </Button>
      </form>
      <p aria-live="polite" className={error ? "text-sm font-semibold text-owed" : saved ? "money text-sm font-semibold text-money-in" : "sr-only"}>
        {error ? t(error) : saved ? t("saved", { amount: formatBirr(current, locale) }) : ""}
      </p>
    </li>
  );
}
