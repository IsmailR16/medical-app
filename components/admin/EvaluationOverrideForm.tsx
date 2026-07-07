"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Save, Calculator } from "lucide-react";
import { overrideEvaluation } from "@/app/(admin)/actions";
import type { Grade } from "@/lib/ai/patient";

const GRADES: Grade[] = ["Excellent", "Good Pass", "Clear Pass", "Borderline", "Clear Fail"];

/** Mirror of scoreToGrade (lib/ai/patient.ts) — patient.ts is server-only. */
function scorePctToGrade(pct: number): Grade {
  const t = pct / 100;
  if (t >= 0.7) return "Excellent";
  if (t >= 0.6) return "Good Pass";
  if (t >= 0.5) return "Clear Pass";
  if (t >= 0.3) return "Borderline";
  return "Clear Fail";
}

interface Props {
  evalId: string;
  initialScorePct: number;
  initialGrade: Grade;
  initialDiagnosisCorrect: boolean;
  initialSummary: string;
  initialStrengths: string[];
  initialImprovements: string[];
  initialRubricJson: string;
}

export function EvaluationOverrideForm({
  evalId,
  initialScorePct,
  initialGrade,
  initialDiagnosisCorrect,
  initialSummary,
  initialStrengths,
  initialImprovements,
  initialRubricJson,
}: Props) {
  const router = useRouter();
  const [scorePct, setScorePct] = useState(String(initialScorePct));
  const [grade, setGrade] = useState<Grade>(initialGrade);
  const [diagnosisCorrect, setDiagnosisCorrect] = useState(initialDiagnosisCorrect);
  const [summary, setSummary] = useState(initialSummary);
  const [strengths, setStrengths] = useState(initialStrengths.join("\n"));
  const [improvements, setImprovements] = useState(initialImprovements.join("\n"));
  const [rubricJson, setRubricJson] = useState(initialRubricJson);
  const [showRubric, setShowRubric] = useState(false);
  const [adminNote, setAdminNote] = useState("");
  const [pending, startTransition] = useTransition();

  function recomputeGrade() {
    const pct = Number(scorePct);
    if (Number.isFinite(pct)) setGrade(scorePctToGrade(pct));
  }

  function handleSave() {
    const pct = Number(scorePct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      toast.error("Poäng måste vara mellan 0 och 100.");
      return;
    }
    startTransition(async () => {
      const res = await overrideEvaluation(evalId, {
        total_score: pct / 100,
        grade,
        diagnosis_correct: diagnosisCorrect,
        summary,
        strengths: strengths.split(/\n+/).map((s) => s.trim()).filter(Boolean),
        improvements: improvements.split(/\n+/).map((s) => s.trim()).filter(Boolean),
        rubricScoresRaw: showRubric ? rubricJson : undefined,
        adminNote,
      });
      if (res.ok) {
        toast.success("Bedömningen uppdaterad");
        router.refresh();
      } else {
        toast.error(res.error);
      }
    });
  }

  const inputCls =
    "w-full px-3.5 py-2.5 bg-[#F9FAFB] border border-[#1d3557]/[0.06] rounded-xl text-[13px] text-[#1d3557] focus:outline-none focus:border-[#457b9d]/40";

  return (
    <div className="bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] p-5 space-y-4">
      <h2 className="text-[15px] font-bold text-[#1d3557]">Justera bedömning</h2>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-[12px] font-semibold text-[#1d3557] mb-1.5">Poäng (%)</label>
          <div className="flex gap-2">
            <input
              type="number"
              min={0}
              max={100}
              value={scorePct}
              onChange={(e) => setScorePct(e.target.value)}
              className={inputCls}
            />
            <button
              onClick={recomputeGrade}
              title="Räkna om betyg från poäng"
              className="shrink-0 inline-flex items-center gap-1.5 px-3 rounded-xl text-[12px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.12] transition-all cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5" strokeWidth={1.5} />
              Betyg
            </button>
          </div>
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-[#1d3557] mb-1.5">Betyg</label>
          <select
            value={grade}
            onChange={(e) => setGrade(e.target.value as Grade)}
            className={`${inputCls} cursor-pointer`}
          >
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
      </div>

      <label className="flex items-center gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          checked={diagnosisCorrect}
          onChange={(e) => setDiagnosisCorrect(e.target.checked)}
          className="w-4 h-4 accent-[#457b9d] cursor-pointer"
        />
        <span className="text-[13px] font-medium text-[#1d3557]">Rätt primärdiagnos</span>
      </label>

      <div>
        <label className="block text-[12px] font-semibold text-[#1d3557] mb-1.5">Sammanfattning</label>
        <textarea
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={3}
          maxLength={4000}
          className={`${inputCls} resize-none`}
        />
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-[12px] font-semibold text-[#1d3557] mb-1.5">
            Styrkor <span className="font-normal text-[#94A3B8]">(en per rad)</span>
          </label>
          <textarea
            value={strengths}
            onChange={(e) => setStrengths(e.target.value)}
            rows={5}
            className={`${inputCls} resize-none`}
          />
        </div>
        <div>
          <label className="block text-[12px] font-semibold text-[#1d3557] mb-1.5">
            Förbättringar <span className="font-normal text-[#94A3B8]">(en per rad)</span>
          </label>
          <textarea
            value={improvements}
            onChange={(e) => setImprovements(e.target.value)}
            rows={5}
            className={`${inputCls} resize-none`}
          />
        </div>
      </div>

      {/* Advanced: raw rubric_scores */}
      <div>
        <button
          onClick={() => setShowRubric((v) => !v)}
          className="text-[12px] font-semibold text-[#457b9d] hover:text-[#3a6781] transition-colors cursor-pointer"
        >
          {showRubric ? "Dölj" : "Visa"} rubric_scores (rå JSON, avancerat)
        </button>
        {showRubric && (
          <textarea
            value={rubricJson}
            onChange={(e) => setRubricJson(e.target.value)}
            spellCheck={false}
            className={`${inputCls} mt-2 min-h-[220px] font-mono text-[12px] resize-y`}
          />
        )}
      </div>

      <div>
        <label className="block text-[12px] font-semibold text-[#1d3557] mb-1.5">
          Anteckning om ändringen <span className="font-normal text-[#94A3B8]">(sparas i audit-loggen)</span>
        </label>
        <input
          value={adminNote}
          onChange={(e) => setAdminNote(e.target.value)}
          maxLength={2000}
          placeholder="T.ex. 'Höjde anamnes efter studentens feedback — frågan var etablerad i chatten.'"
          className={inputCls}
        />
      </div>

      <div className="flex justify-end pt-1">
        <button
          onClick={handleSave}
          disabled={pending}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1d3557] text-white text-[13px] font-semibold rounded-xl hover:bg-[#162a45] active:scale-[0.98] transition-all duration-300 disabled:opacity-50 cursor-pointer shadow-[0_2px_8px_-2px_rgba(29,53,87,0.3)]"
        >
          <Save className="w-4 h-4" strokeWidth={1.5} />
          {pending ? "Sparar…" : "Spara ändring"}
        </button>
      </div>
    </div>
  );
}
