"use server";

import { revalidatePath } from "next/cache";
import { resetDemoBusiness } from "@/server/dal/demo";
import { redirectTo } from "@/server/dal/session";

export type DemoResetState = { error?: "not_ready" | "not_allowed" | "failed" } | undefined;

/** Owner of the demo business: remove everything in it and load the demo again. */
export async function resetDemo(_prev: DemoResetState, formData: FormData): Promise<DemoResetState> {
  if (formData.get("confirm") !== "reset") return { error: "failed" };
  const result = await resetDemoBusiness();
  if (result !== "ok") return { error: result };
  revalidatePath("/", "layout");
  return redirectTo("/export?demo=reset");
}
