import { z } from "zod";
import { INVITE_CODE } from "@/lib/galmee/staff";
import { PRICE_BATCH } from "@/lib/price-change";
import { RETURN_METHODS } from "@/lib/sale-return";
import { plainTyped } from "@/lib/galmee/typed-number";

/** Numbers as people type them: "1,250.50" and "12,5". */
const typed = <T extends z.ZodType>(number: T) => z.preprocess(plainTyped, number);

export const MIN_PASSWORD = 10;

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().max(128),
});

export const signupSchema = credentialsSchema.extend({
  password: z.string().min(MIN_PASSWORD).max(128),
});

// Ethiopian numbers: 09xxxxxxxx, 07xxxxxxxx or +2519xxxxxxxx; spaces and dashes allowed.
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^(\+251|0)[1-9]\d{8}$/));

export const onboardingSchema = z.object({
  shopName: z.string().trim().min(2).max(120),
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
});

export const uuidParam = z.string().uuid();

/** Search text from the URL. Characters that mean something to the query filter are dropped. */
export const searchParam = z
  .string()
  .max(60)
  .transform((v) => v.replace(/[,()"\\%_*]/g, " ").trim());

export const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.union([z.literal(""), phoneSchema]).transform((v) => v || null),
  creditLimit: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(plainTyped(v))))
    .pipe(z.number().min(0).max(100_000_000).nullable()),
  notes: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null),
});

export const PAY_METHODS = ["cash", "telebirr", "cbe_birr", "bank", "other"] as const;

export const promiseSchema = z.object({
  customer: uuidParam,
  promisedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(plainTyped(v))))
    .pipe(z.number().positive().max(100_000_000).nullable()),
  note: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null),
});

/**
 * Where to go after signing in or up. Only an invite link (/join/<code>) is
 * accepted, so the parameter can never send someone to another site or page.
 */
export function joinNext(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /^\/join\/([^/?#]+)$/.exec(value);
  return m && INVITE_CODE.test(m[1]) ? value : null;
}

export function formToObject(formData: FormData, keys: readonly string[]) {
  return Object.fromEntries(keys.map((k) => [k, formData.get(k) ?? ""]));
}

const stockCount = typed(z.coerce
  .number()
  .min(0)
  .max(10_000_000)
  .refine((n) => Math.round(n * 1000) === n * 1000));

/** `book` is the number the screen showed: a sale made meanwhile must not be written over. */
export const correctBatchSchema = z.object({ item: uuidParam, batch: uuidParam, book: stockCount, found: stockCount });

/** The differences of a shelf count. */
export const shelfCountSchema = z.object({
  lines: z
    .array(z.object({ itemId: uuidParam, batchId: uuidParam, expectedQty: stockCount, newQty: stockCount }))
    .min(1)
    .max(1000),
});

export const priceChangeSchema = z.object({
  item: uuidParam,
  kind: z.enum(["retail", "wholesale"]),
  shown: z.number().min(0),
  price: z.number().positive().max(100_000_000),
});

/** Why goods leave the shelf without a sale; the database accepts exactly these. */
export const STOCK_OUT_REASONS = ["damaged", "expired", "own_use", "returned", "count"] as const;

export const stockOutSchema = z.object({
  item: uuidParam,
  clientRef: uuidParam,
  qty: typed(z.coerce
    .number()
    .positive()
    .max(10_000_000)
    .refine((n) => Math.round(n * 1000) === n * 1000)),
  reason: z.enum(STOCK_OUT_REASONS),
});

export const receiveStockSchema = z.object({
  item: uuidParam,
  clientRef: uuidParam,
  qty: typed(z.coerce.number().positive().max(10_000_000)),
  cost: typed(z.coerce.number().min(0).max(100_000_000)),
  batch: z
    .string()
    .trim()
    .max(60)
    .transform((v) => v || undefined),
});

const optionalName = z
  .string()
  .trim()
  .max(120)
  .transform((v) => v || null);

export const itemSchema = z.object({
  nameEn: z.string().trim().min(2).max(120),
  nameAm: optionalName,
  nameOm: optionalName,
  unit: z.string().trim().min(1).max(20),
  price: typed(z.coerce.number().min(0).max(100_000_000)),
  cost: typed(z.coerce.number().min(0).max(100_000_000)),
  reorderLevel: typed(z.coerce.number().min(0).max(10_000_000)),
});

export const MAX_SALE_LINES = 30;

const saleLineSchema = z.object({
  item: uuidParam,
  qty: typed(z.coerce.number().positive().max(10_000_000)),
  /** Agreed with the buyer; left out for the list price. */
  price: z
    .number()
    .positive()
    .max(100_000_000)
    .transform((v) => Math.round(v * 100) / 100)
    .optional(),
});

/** A sale to a known customer where part or all of the total may stay on credit. */
export const creditSaleSchema = z.object({
  customer: uuidParam,
  clientRef: uuidParam,
  lines: z
    .string()
    .max(10_000)
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "lines_json" });
        return z.NEVER;
      }
    })
    .pipe(z.array(saleLineSchema).min(1).max(MAX_SALE_LINES)),
  paid: z.union([z.literal(""), typed(z.coerce.number().min(0).max(100_000_000))]).transform((v) => (v === "" ? 0 : v)),
  method: z.enum(PAY_METHODS),
  due: z
    .union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
    .transform((v) => v || undefined),
  override: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  reason: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || undefined),
});

export type CreditSaleInput = z.infer<typeof creditSaleSchema>;

/** A sale to somebody who pays at once and is not in the book. */
export const cashSaleSchema = z.object({
  clientRef: uuidParam,
  lines: z.array(saleLineSchema).min(1).max(MAX_SALE_LINES),
  method: z.enum(PAY_METHODS),
});
export type CashSaleInput = z.infer<typeof cashSaleSchema>;

export const saleReturnSchema = z.object({
  saleId: uuidParam,
  lines: z.array(z.object({ lineId: uuidParam, qty: z.number().positive().max(10_000_000) })).min(1).max(200),
  reason: z.string().trim().min(3).max(200),
  restock: z.boolean(),
  method: z.enum(RETURN_METHODS).optional(),
  clientRef: uuidParam,
});

export const priceChangesSchema = z.array(priceChangeSchema).min(1).max(PRICE_BATCH);

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const shortNote = (max: number) => z.string().trim().max(max).transform((v) => v || null);

export const supplierSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.union([z.literal(""), phoneSchema]).transform((v) => v || null),
  note: shortNote(300),
});

export const creditDeliverySchema = z.object({ supplier: uuidParam, clientRef: uuidParam });

export const supplierEntrySchema = z.object({
  supplier: uuidParam,
  kind: z.enum(["bill", "payment"]),
  clientRef: uuidParam,
  amount: z
    .string()
    .trim()
    .transform((v) => Number(plainTyped(v)))
    .pipe(z.number().positive().max(100_000_000)),
  day: isoDay,
  due: z.union([z.literal(""), isoDay]).transform((v) => v || null),
  method: z.union([z.literal(""), z.enum(PAY_METHODS)]).transform((v) => v || null),
  note: shortNote(200),
});
