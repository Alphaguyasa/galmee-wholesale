import { getTranslations } from "next-intl/server";
import { ShieldAlert, ShieldCheck, ShieldHalf, ShieldQuestion } from "lucide-react";
import { StatusBadge } from "@/components/galmee/status-badge";
import { gradeTone, onTimePercent, type GradeDTO } from "@/lib/grade";

const ICONS = { A: ShieldCheck, B: ShieldHalf, C: ShieldAlert, N: ShieldQuestion } as const;

/** Letter + word (never colour alone) and the one sentence that explains it; numbers only when allowed. */
export async function GradeChip({ grade, showNumbers }: { grade: GradeDTO; showNumbers: boolean }) {
  const t = await getTranslations("Grade");
  const percent = onTimePercent(grade.onTimeRatio);
  return (
    <div className="grid gap-1">
      <StatusBadge tone={gradeTone(grade.grade)} icon={ICONS[grade.grade]} className="justify-self-start">
        {t(`label_${grade.grade}`)}
      </StatusBadge>
      <p className="text-sm">{t(`why_${grade.grade}`)}</p>
      {showNumbers ? (
        <p className="text-sm text-muted-foreground">
          {t("numbers", {
            cycles: grade.cycles,
            percent: percent ?? 0,
            hasPercent: percent === null ? "no" : "yes",
            late: grade.maxDaysLate,
            overdue: grade.overdueDays,
          })}
        </p>
      ) : null}
    </div>
  );
}
