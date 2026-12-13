import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { pageReaderFromEnv, pageReadingAvailable } from "@/lib/galmee/page-reader";
import { MAX_OPEN_DRAFTS, canImport } from "@/lib/galmee/notebook-import";
import { readDraft, storedRows, type ReadClient, type ReadFailure, type WaitingPage } from "@/lib/galmee/notebook-read";
import type { ExtractedRow } from "@/lib/galmee/notebook-extract";
import { getSession } from "./session";

export type NotebookReadDTO =
  | { ok: true; rows: ExtractedRow[]; needsReview: number }
  | { ok: false; reason: ReadFailure | "reading_off" };

/** Whether this deployment can read notebook photos at all (a reading key is configured). */
export function notebookReadingAvailable(): boolean {
  return pageReadingAvailable();
}

/**
 * Reads one photographed credit-notebook page and stores the checked rows for review.
 * Owners and managers only; the database checks the same again, plus the business's daily reading cap,
 * before anything is sent to the reader.
 */
export async function readNotebookDraft(draftId: string): Promise<NotebookReadDTO> {
  const session = await getSession();
  if (!canImport(session.profile.role)) return { ok: false, reason: "not_allowed" };
  const reader = pageReaderFromEnv();
  if (!reader) return { ok: false, reason: "reading_off" };
  const supabase = await createClient();
  // The import RPCs are newer than the generated types; ReadClient names exactly what is used.
  return readDraft({ client: supabase as unknown as ReadClient, draftId, reader });
}

/**
 * Credit-notebook pages of this business that are photographed but not confirmed or removed yet, newest first.
 * Owners and managers only (the table's own policy says the same).
 */
export async function listWaitingNotebookPages(): Promise<WaitingPage[]> {
  const session = await getSession();
  if (!canImport(session.profile.role)) return [];
  // import_drafts is newer than the generated types.
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const { data, error } = await supabase
    .from("import_drafts")
    .select("id, photo_path, status, extracted, created_at")
    .eq("kind", "customer_balances")
    .in("status", ["uploaded", "extracted"])
    .order("created_at", { ascending: false })
    .limit(MAX_OPEN_DRAFTS);
  if (error) throw new Error("notebook_pages_failed");
  return (data as { id: string; photo_path: string; status: string; extracted: unknown; created_at: string }[]).map((d) => ({
    id: d.id,
    photoPath: d.photo_path,
    createdAt: d.created_at,
    rows: d.status === "extracted" ? storedRows(d.extracted) : null,
  }));
}
