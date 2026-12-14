import { addisToday } from "@/lib/daily-cash";
import { exportFileName, isExportKind } from "@/lib/csv";
import { buildExport, checkExportAccess } from "@/server/dal/export";
import { hasRecentAuth } from "@/server/dal/reauth";

/** Download one part of the business's book as CSV (owner or manager, recent password). */
export async function GET(_request: Request, { params }: RouteContext<"/api/export/[kind]">) {
  const { kind } = await params;
  if (!isExportKind(kind)) return new Response("Not found", { status: 404 });

  const access = await checkExportAccess();
  if (access === "logged_out") return new Response("Unauthorized", { status: 401 });
  if (access === "not_allowed") return new Response("Forbidden", { status: 403 });
  // Bulk downloads need the password typed within the last 15 minutes (the export page asks for it first).
  if (!(await hasRecentAuth())) return new Response("Password needed again", { status: 403 });

  let body: string;
  try {
    body = await buildExport(kind);
  } catch {
    return new Response("Export failed", { status: 500 });
  }

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(kind, addisToday())}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
