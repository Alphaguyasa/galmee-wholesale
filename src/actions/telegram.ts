"use server";

import { createMyLinkCode, revokeTelegramLink } from "@/server/dal/telegram";
import { getSession, redirectTo } from "@/server/dal/session";
import { uuidParam } from "@/server/validation";

export type LinkState = { error?: string; url?: string } | undefined;

export async function connectTelegram(): Promise<LinkState> {
  const session = await getSession();
  const kind = session.profile.role === "owner" || session.profile.role === "manager" ? "owner" : "staff";
  const result = await createMyLinkCode(kind);
  return result.ok ? { url: result.url } : { error: result.error };
}

export async function disconnectTelegram(formData: FormData): Promise<void> {
  await getSession();
  const parsed = uuidParam.safeParse(formData.get("link"));
  if (parsed.success) await revokeTelegramLink(parsed.data);
  return redirectTo("/telegram");
}
