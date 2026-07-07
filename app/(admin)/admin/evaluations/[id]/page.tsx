import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, MessagesSquare } from "lucide-react";
import { getAdminEvaluation } from "@/lib/db/admin";
import { EvaluationOverrideForm } from "@/components/admin/EvaluationOverrideForm";
import { fmtDateTime } from "@/components/admin/ui";
import { getGradeBadgeStyle } from "@/lib/ui/scores";

export const metadata: Metadata = { title: "Justera bedömning" };
export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminEvaluationEditPage({ params }: PageProps) {
  const { id } = await params;
  const ev = await getAdminEvaluation(id);
  if (!ev) notFound();

  const rubricJson = JSON.stringify(ev.rubric_scores ?? [], null, 2);

  return (
    <div className="p-5 md:p-8 max-w-[900px] mx-auto">
      <Link
        href="/admin/evaluations"
        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#457b9d] hover:text-[#3a6781] transition-colors mb-4"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
        Tillbaka till utvärderingar
      </Link>

      <div className="flex items-center gap-3 mb-1">
        <h1 className="text-2xl font-extrabold text-[#1d3557] tracking-tight">{ev.case_title}</h1>
        <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${getGradeBadgeStyle(ev.grade)}`}>
          {ev.grade}
        </span>
      </div>
      <p className="text-[13px] text-[#94A3B8] mb-3">
        {ev.user_email} · {ev.case_specialty} · {fmtDateTime(ev.created_at)}
      </p>

      <div className="mb-5">
        <Link
          href={`/admin/sessions/${ev.session_id}`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#457b9d]/[0.08] border border-[#457b9d]/20 text-[#457b9d] hover:bg-[#457b9d]/[0.14] transition-all"
        >
          <MessagesSquare className="w-3.5 h-3.5" strokeWidth={1.5} />
          Se hela sessionen (chatt + prover)
        </Link>
      </div>

      {/* Audit banner */}
      {ev.edited_at && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/60 bg-amber-50 p-3.5 mb-5">
          <Pencil className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" strokeWidth={1.5} />
          <div className="text-[12px] text-[#1d3557]/80">
            Manuellt justerad {fmtDateTime(ev.edited_at)}
            {ev.admin_note ? ` — "${ev.admin_note}"` : ""}. Originalbedömningen (AI) är sparad i
            audit-loggen (<code>original_snapshot</code>).
          </div>
        </div>
      )}

      {/* Facit + student submission (context for grading) */}
      <div className="grid md:grid-cols-2 gap-4 mb-5">
        <div className="bg-[#F9FAFB] rounded-2xl border border-[#1d3557]/[0.06] p-5">
          <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-2">
            Facit-diagnos
          </p>
          <p className="text-[14px] font-semibold text-[#1d3557]">{ev.hidden_diagnosis || "—"}</p>
        </div>
        <div className="bg-[#F9FAFB] rounded-2xl border border-[#1d3557]/[0.06] p-5">
          <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-2">
            Studentens diagnos
          </p>
          <p className="text-[14px] font-semibold text-[#1d3557]">{ev.primary_diagnosis || "—"}</p>
        </div>
      </div>

      <div className="bg-[#F9FAFB] rounded-2xl border border-[#1d3557]/[0.06] p-5 mb-5 space-y-3">
        <div>
          <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-1">
            Differentialdiagnoser
          </p>
          <p className="text-[13px] text-[#1d3557]/80">
            {ev.differential_diagnoses && ev.differential_diagnoses.length > 0
              ? ev.differential_diagnoses.join(", ")
              : "—"}
          </p>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-1">
            Handläggningsplan
          </p>
          <p className="text-[13px] text-[#1d3557]/80 whitespace-pre-wrap">{ev.treatment_plan || "—"}</p>
        </div>
        {ev.reasoning && (
          <div>
            <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-1">
              Resonemang
            </p>
            <p className="text-[13px] text-[#1d3557]/80 whitespace-pre-wrap">{ev.reasoning}</p>
          </div>
        )}
      </div>

      <EvaluationOverrideForm
        evalId={ev.id}
        initialScorePct={Math.round(ev.total_score * 100)}
        initialGrade={ev.grade}
        initialDiagnosisCorrect={ev.diagnosis_correct}
        initialSummary={ev.summary}
        initialStrengths={ev.strengths}
        initialImprovements={ev.improvements}
        initialRubricJson={rubricJson}
      />
    </div>
  );
}
