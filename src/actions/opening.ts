"use server";

import { z } from "zod";
import type { QuickAddSaveResult } from "@/lib/galmee/quick-add";
import { addOpeningBalance } from "@/server/dal/opening";

const entrySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((v) => !/[<>\u0000-\u001f\u007f]/.test(v)),
  phone: z.string().regex(/^251[79]\d{8}$/).nullable(),
  amountSantim: z.number().int().min(1).max(1_000_000_000),
});
const refSchema = z.string().regex(/^qa-[0-9a-f-]{36}$/);

/** Save one typed opening balance (owner or manager). Safe to retry: the same clientRef is added once. */
export async function saveOpeningBalance(entry: unknown, clientRef: unknown): Promise<QuickAddSaveResult> {
  const e = entrySchema.safeParse(entry);
  const r = refSchema.safeParse(clientRef);
  if (!e.success || !r.success) return { ok: false, code: "generic" };
  return addOpeningBalance(e.data, r.data);
}
