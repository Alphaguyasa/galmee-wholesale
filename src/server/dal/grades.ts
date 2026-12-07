import "server-only";
import { createClient } from "@/lib/supabase/server";
import { parseGrade, type Grade, type GradeDTO } from "@/lib/grade";
import { readAllPages } from "@/lib/staff-collections";

/**
 * Shop grades from wh_customer_grade_cache (read through RLS: only this business's shops). Before the grade table
 * exists in the database, or when a shop has not been graded yet, there is simply no grade and nothing is shown.
 */
const MISSING_TABLE = new Set(["42P01", "PGRST205"]);

export async function getCustomerGrade(customerId: string): Promise<GradeDTO | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("wh_customer_grade_cache")
    .select("grade, cycles, on_time_ratio, max_days_late, overdue_days")
    .eq("customer_id", customerId)
    .maybeSingle();
  if (error) {
    if (MISSING_TABLE.has(error.code)) return null;
    throw new Error("grade_load_failed");
  }
  const grade = parseGrade(data?.grade);
  if (!data || !grade) return null;
  return {
    grade,
    cycles: data.cycles,
    onTimeRatio: data.on_time_ratio === null ? null : Number(data.on_time_ratio),
    maxDaysLate: data.max_days_late,
    overdueDays: data.overdue_days,
  };
}

/** Every graded shop of this business: customer id -> grade. Empty before grading exists. */
export async function listGrades(): Promise<Map<string, Grade>> {
  const supabase = await createClient();
  const { data, error } = await readAllPages<{ customer_id: string; grade: string }>(
    (from, to) => supabase.from("wh_customer_grade_cache").select("customer_id, grade").order("customer_id").range(from, to),
    1000,
    20_000,
  );
  if (error || !data) {
    if (error && "code" in error && MISSING_TABLE.has(String(error.code))) return new Map();
    throw new Error("grades_load_failed");
  }
  const map = new Map<string, Grade>();
  for (const r of data) {
    const g = parseGrade(r.grade);
    if (g) map.set(r.customer_id, g);
  }
  return map;
}
