"use client";

import { useActionState, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { openPacks, removePack, savePack, takeOpeningBack, type PackState } from "@/actions/packs";
import { ClientRefInput } from "@/components/galmee/client-ref-input";
import { KeptForm } from "@/components/galmee/kept-form";
import { ItemPicker } from "@/components/item-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { steady } from "@/lib/galmee/steady";
import { typedNumber } from "@/lib/galmee/typed-number";
import { useBilling } from "@/lib/galmee/use-billing";
import { formatQty } from "@/lib/money";

function Frame({ action, submit, variant, children }: { action: (prev: PackState, formData: FormData) => Promise<PackState>; submit: string; variant?: "outline"; children: ReactNode }) {
  const t = useTranslations("Packs");
  const { locked } = useBilling();
  const [state, formAction, pending] = useActionState(steady(action), undefined);
  const error = locked ? "errorLocked" : state?.error;
  return (
    <KeptForm action={formAction} className="grid gap-3">
      {children}
      {error ? (
        <p role="alert" className="flex items-start gap-2 text-destructive">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {t(error)}
        </p>
      ) : null}
      <Button type="submit" size="lg" variant={variant} disabled={pending || locked} aria-busy={pending} className="h-auto min-h-12 justify-self-start whitespace-normal">
        {submit}
      </Button>
    </KeptForm>
  );
}

/** Opens packs; what will be on the shelf is said before it is done. */
export function OpenPackForm({ packId, unit, looseUnit, units, start, from }: { packId: string; unit: string; looseUnit: string; units: number; start: number; from: string | null }) {
  const t = useTranslations("Packs");
  const [packs, setPacks] = useState(String(start));
  const [clientRef] = useState(() => crypto.randomUUID());
  const n = typedNumber(packs, 3) ?? 0;
  return (
    <Frame action={openPacks} submit={t("open")}>
      <input type="hidden" name="pack" value={packId} />
      <ClientRefInput value={clientRef} />
      {from ? <input type="hidden" name="from" value={from} /> : null}
      <div className="grid gap-2">
        <Label htmlFor="packs">{t("howMany", { unit })}</Label>
        <Input id="packs" name="packs" value={packs} onChange={(e) => setPacks(e.target.value)} inputMode="numeric" autoComplete="off" required aria-describedby="packs-gives" className="money h-12 text-base" />
        <p id="packs-gives" aria-live="polite" className="money text-sm">
          {n > 0 ? t("gives", { qty: formatQty(n * units), unit: looseUnit }) : null}
        </p>
      </div>
    </Frame>
  );
}

/** Owner and managers: which item comes out of this one, and how many. */
export function PackRuleForm({ packId, unit, items, current }: { packId: string; unit: string; items: { id: string; name: string; price: number }[]; current: { id: string; units: number } | null }) {
  const t = useTranslations("Packs");
  const [loose, setLoose] = useState(current?.id ?? "");
  return (
    <div className="grid gap-4">
      <Frame action={savePack} submit={t("save")} variant={current ? "outline" : undefined}>
        <input type="hidden" name="pack" value={packId} />
        <input type="hidden" name="unit" value={loose} />
        <div className="grid gap-2">
          <ItemPicker id="loose" label={t("looseItem")} items={items} value={loose} onChange={setLoose} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="units">{t("unitsIn", { unit })}</Label>
          <Input id="units" name="units" defaultValue={current?.units ?? ""} inputMode="numeric" autoComplete="off" required className="money h-12 text-base" />
        </div>
      </Frame>
      {current ? (
        <Frame action={removePack} submit={t("removeRule")} variant="outline">
          <input type="hidden" name="pack" value={packId} />
        </Frame>
      ) : null}
    </div>
  );
}

export function TakeOpeningBack({ openingId }: { openingId: string }) {
  const t = useTranslations("Packs");
  return (
    <Frame action={takeOpeningBack} submit={t("takeBack")} variant="outline">
      <input type="hidden" name="opening" value={openingId} />
    </Frame>
  );
}
