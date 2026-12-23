// @vitest-environment jsdom
/**
 * Accessibility check for the wholesale forms: each form is rendered the way
 * its page renders it, in all three languages, and run through axe-core's
 * WCAG 2.1 A/AA rules (labels, names, ids, roles). Colour contrast is checked
 * on the tokens by src/lib/galmee/contrast.test.ts.
 */
import { createElement, type FC, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import am from "../../messages/am.json";
import en from "../../messages/en.json";
import om from "../../messages/om.json";
import { axeViolations } from "@/lib/galmee/a11y-check";
import { CashSaleForm } from "./cash-sale-form";
import { CreditSaleForm } from "./credit-sale-form";
import { CustomerForm } from "./customer-form";
import { CustomerSmsForm } from "./customer-sms-form";
import { ItemForm } from "./item-form";
import { PromiseForm } from "./promise-form";
import { ReceiveStockForm } from "./receive-stock-form";
import { RepaymentForm } from "./repayment-form";
import { StockOutForm } from "./stock-out-form";
import { StrikeOutForm, SupplierEntryForm, SupplierForm } from "./supplier-forms";
import { WholesalePriceForm } from "./wholesale-price-form";

// Forms post to server actions and use the app router; the check only renders them.
vi.mock("@/actions/items", () => ({ createItem: async () => undefined, addStock: async () => undefined, removeStock: async () => undefined, saveWholesalePrice: async () => undefined }));
vi.mock("@/actions/customers", () => ({ createCustomer: async () => undefined, editCustomer: async () => undefined }));
vi.mock("@/actions/sales", () => ({ giveOnCredit: async () => undefined, sellForCash: async () => ({ error: "errorSave" }) }));
vi.mock("@/actions/promises", () => ({ addPromise: async () => undefined }));
vi.mock("@/actions/suppliers", () => ({ saveSupplier: async () => undefined, saveSupplierEntry: async () => undefined, strikeOutEntry: async () => undefined }));
vi.mock("@/actions/sms", () => ({ saveCustomerSms: async () => undefined }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never),
  useRouter: () => ({ push() {}, refresh() {}, replace() {} }),
  usePathname: () => "/",
}));

const MESSAGES = { en, am, om } as const;
const LANGS = ["en", "am", "om"] as const;
const TODAY = "2026-12-21";

const cases: [string, () => ReactElement][] = [
  ["CustomerForm", () => createElement(CustomerForm)],
  ["CustomerForm (edit)", () => createElement(CustomerForm, { customer: { id: "c1", name: "Bole Suuq", phone: "0911000000", creditLimit: 5000, notes: "Next to the mill" } })],
  ["ItemForm", () => createElement(ItemForm)],
  ["PromiseForm", () => createElement(PromiseForm, { customerId: "c1", today: TODAY, maxDay: "2027-03-21" })],
  ["RepaymentForm", () => createElement(RepaymentForm, { customerId: "c1", balance: 120000 })],
  [
    "CreditSaleForm",
    () =>
      createElement(CreditSaleForm, {
        userId: "u1",
        customerId: "c1",
        items: [{ id: "i1", name: "Sugar 50 kg", unit: "sack", price: 650000, onHand: 12 }],
        balance: 120000,
        ceiling: 100000,
      }),
  ],
  ["CashSaleForm", () => createElement(CashSaleForm, { userId: "u1", items: [{ id: "i1", name: "Sugar 50 kg", unit: "sack", price: 650000, onHand: 12 }] })],
  ["ReceiveStockForm", () => createElement(ReceiveStockForm, { itemId: "i1", unit: "sack", lastCost: 600000, suppliers: [{ id: "s1", name: "Sugar factory" }] })],
  ["StockOutForm", () => createElement(StockOutForm, { itemId: "i1", unit: "sack" })],
  ["WholesalePriceForm", () => createElement(WholesalePriceForm, { itemId: "i1", unit: "sack", current: 640000 })],
  ["SupplierForm", () => createElement(SupplierForm, { supplier: { id: "s1", name: "Sugar factory", phone: null, note: null, active: true } })],
  ["SupplierEntryForm (bill)", () => createElement(SupplierEntryForm, { supplierId: "s1", kind: "bill", owed: 0, today: TODAY })],
  ["SupplierEntryForm (payment)", () => createElement(SupplierEntryForm, { supplierId: "s1", kind: "payment", owed: 500, today: TODAY })],
  ["StrikeOutForm", () => createElement(StrikeOutForm, { supplierId: "s1", entryId: "e1" })],
  ["CustomerSmsForm", () => createElement(CustomerSmsForm, { customerId: "c1", optedOut: false, lang: "am" })],
];

const Intl = NextIntlClientProvider as unknown as FC<{ locale: string; messages: object; timeZone: string; children?: ReactNode }>;
const render = (el: ReactElement, lang: (typeof LANGS)[number]) =>
  renderToStaticMarkup(createElement(Intl, { locale: lang, messages: MESSAGES[lang], timeZone: "Africa/Addis_Ababa" }, el));

describe("wholesale forms pass axe (WCAG 2.1 A/AA, contrast checked on the tokens)", () => {
  for (const [name, el] of cases) {
    it(name, async () => {
      for (const lang of LANGS) {
        const html = render(el(), lang);
        expect(html, `${name} (${lang}) renders a field`).toMatch(/<(input|select|textarea)\b/);
        expect(await axeViolations(html, lang), `${name} (${lang})`).toEqual([]);
      }
    });
  }
});
