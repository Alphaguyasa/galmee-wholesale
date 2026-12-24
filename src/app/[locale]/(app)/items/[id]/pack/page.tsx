import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { OpenPackForm, PackRuleForm, TakeOpeningBack } from "@/components/pack-forms";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { addisTime } from "@/lib/csv";
import { formatEthiopianDate } from "@/lib/ethiopian-calendar";
import { formatQty } from "@/lib/money";
import { packReturn } from "@/lib/packs";
import { getItem, listItems } from "@/server/dal/items";
import { getItemPacks, listOpenings } from "@/server/dal/packs";
import { getSession } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

/** One item that is a pack of another: open it here; owner and managers say here what is in it. */
export default async function PackPage({ params, searchParams }: PageProps<"/[locale]/items/[id]/pack">) {
  const [{ locale: rawLocale, id }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(rawLocale);
  const locale = rawLocale as AppLocale;
  if (!uuidParam.safeParse(id).success) notFound();
  const [t, ti, item, packs, { profile }] = await Promise.all([getTranslations("Packs"), getTranslations("Items"), getItem(id, locale), getItemPacks(id, locale), getSession()]);
  if (!item || !packs) notFound();
  const canManage = profile.role !== "staff";
  const loose = packs.opensInto;
  if (!loose && !canManage) notFound();
  const [others, openings] = await Promise.all([canManage ? listItems("", locale) : [], loose ? listOpenings(id) : []]);
  const from = typeof sp.from === "string" ? sp.from : null;
  const asked = Number(sp.open);
  const whole = Math.floor(item.onHand);
  const rule = (
    <PackRuleForm
      packId={item.id}
      unit={item.unit}
      items={others.filter((i) => i.id !== item.id).sort((a, b) => a.name.localeCompare(b.name, locale)).map(({ id: itemId, name, price }) => ({ id: itemId, name, price }))}
      current={loose ? { id: loose.id, units: loose.units } : null}
    />
  );

  return (
    <section className="grid max-w-md min-w-0 gap-5 p-4 md:p-0">
      <Link href={packReturn(from, item.id)} className="inline-flex min-h-12 w-fit items-center text-primary underline underline-offset-4">
        {from ? t("backToSale") : item.name}
      </Link>
      <div className="grid gap-1">
        <h1 className="text-[1.375rem] font-bold break-words">{loose ? t("openTitle", { name: item.name }) : t("setTitle", { name: item.name })}</h1>
        <p className="money">{ti("onHand", { qty: formatQty(item.onHand), unit: item.unit })}</p>
        {loose ? (
          <>
            <p className="money font-semibold break-words">{t("rule", { unit: item.unit, qty: formatQty(loose.units), loose: loose.name })}</p>
            <p className="money text-sm text-muted-foreground">{t("looseNow", { qty: formatQty(loose.onHand), unit: loose.unit })}</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t("setIntro")}</p>
        )}
      </div>
      {!loose ? (
        rule
      ) : (
        <>
          {whole > 0 ? (
            <OpenPackForm packId={item.id} unit={item.unit} looseUnit={loose.unit} units={loose.units} start={Number.isInteger(asked) && asked > 0 ? Math.min(asked, whole) : 1} from={from} />
          ) : (
            <p className="rounded-md border p-3">{t("noneLeft")}</p>
          )}
          {openings.length > 0 ? (
            <section aria-labelledby="opened" className="grid gap-2">
              <h2 id="opened" className="text-lg font-bold">{t("opened")}</h2>
              <ul className="divide-y rounded-md border bg-card">
                {openings.map((o) => (
                  <li key={o.id} className="grid gap-2 p-3">
                    <p className="money font-bold">{t("openedLine", { packs: formatQty(o.packs), unit: item.unit, qty: formatQty(o.packs * o.units), loose: loose.unit })}</p>
                    <p className="money text-sm text-muted-foreground">
                      {formatEthiopianDate(o.at, locale)} · {addisTime(o.at)}
                    </p>
                    {canManage || o.mine ? <TakeOpeningBack openingId={o.id} /> : null}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground">{t("takeBackHint")}</p>
            </section>
          ) : null}
          {canManage ? (
            <details className="border-y">
              <summary className="flex min-h-12 cursor-pointer items-center font-semibold">{t("changeRule")}</summary>
              <div className="pb-4">{rule}</div>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}
