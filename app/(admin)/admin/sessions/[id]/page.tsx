import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, ClipboardCheck, Stethoscope } from "lucide-react";
import { getAdminSessionDetail } from "@/lib/db/admin";
import type { OrderableSection } from "@/lib/db/dashboard";
import { ChatBubble } from "@/components/dashboard/ChatBubble";
import { SessionStatusBadge } from "@/components/dashboard/SessionStatusBadge";
import { fmtDateTime } from "@/components/admin/ui";
import { SessionCostSummary } from "@/components/admin/CostSummary";

export const metadata: Metadata = { title: "Session" };
export const dynamic = "force-dynamic";

const SECTION_TITLES: Record<OrderableSection, string> = {
  vitals: "Vitalparametrar",
  labs: "Laboratorieprover",
  imaging: "Bilddiagnostik / EKG",
  physical_exam: "Status",
};
const SECTION_ORDER: OrderableSection[] = ["vitals", "labs", "imaging", "physical_exam"];

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminSessionDetailPage({ params }: PageProps) {
  const { id } = await params;
  const s = await getAdminSessionDetail(id);
  if (!s) notFound();

  const hasSubmission = Boolean(s.primary_diagnosis || s.treatment_plan);
  const grouped = SECTION_ORDER.map((section) => ({
    section,
    items: s.ordered_items.filter((it) => it.section === section),
  })).filter((g) => g.items.length > 0);

  const fmtTime = (iso: string) =>
    new Date(iso).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="p-5 md:p-8 max-w-[1000px] mx-auto">
      <Link
        href="/admin/sessions"
        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#457b9d] hover:text-[#3a6781] transition-colors mb-4"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
        Tillbaka till sessioner
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-1">
        <h1 className="text-2xl font-extrabold text-[#1d3557] tracking-tight">{s.case_title}</h1>
        <SessionStatusBadge status={s.status} variant="detail" />
      </div>
      <p className="text-[13px] text-[#94A3B8] mb-4">
        {s.user_email} · {s.case_specialty} · {s.case_clinical_setting} · startad{" "}
        {fmtDateTime(s.started_at)}
        {s.submitted_at ? ` · inlämnad ${fmtDateTime(s.submitted_at)}` : ""}
      </p>

      {/* Quick actions */}
      <div className="flex flex-wrap gap-2 mb-6">
        <Link
          href={`/admin/cases/${s.case_id}`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.14] transition-all"
        >
          <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
          Redigera fallet
        </Link>
        {s.evaluation_id && (
          <Link
            href={`/admin/evaluations/${s.evaluation_id}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.14] transition-all"
          >
            <ClipboardCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
            Justera bedömningen
          </Link>
        )}
      </div>

      <SessionCostSummary sessionId={s.id} />

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Left column: submission + ordered tests + facit */}
        <div className="space-y-5">
          {/* Facit */}
          <div className="bg-[#F9FAFB] rounded-2xl border border-[#1d3557]/[0.06] p-5">
            <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-1.5">
              Facit-diagnos
            </p>
            <p className="text-[14px] font-semibold text-[#1d3557]">{s.hidden_diagnosis || "—"}</p>
          </div>

          {/* Submission */}
          <div className="bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] p-5">
            <h2 className="text-[15px] font-bold text-[#1d3557] mb-3">Inlämnad bedömning</h2>
            {hasSubmission ? (
              <div className="space-y-3">
                <SubmissionField label="Primär diagnos" value={s.primary_diagnosis} />
                <SubmissionField
                  label="Differentialdiagnoser"
                  value={
                    s.differential_diagnoses && s.differential_diagnoses.length > 0
                      ? s.differential_diagnoses.join(", ")
                      : null
                  }
                />
                <SubmissionField label="Handläggningsplan" value={s.treatment_plan} />
                <SubmissionField label="Resonemang" value={s.reasoning} />
              </div>
            ) : (
              <p className="text-[13px] text-[#94A3B8]">
                Ingen inlämning ännu (sessionen är {s.status === "active" ? "pågående" : s.status}).
              </p>
            )}
          </div>

          {/* Ordered investigations */}
          <div className="bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] p-5">
            <div className="flex items-center gap-2 mb-3">
              <Stethoscope className="w-4 h-4 text-[#457b9d]" strokeWidth={1.5} />
              <h2 className="text-[15px] font-bold text-[#1d3557]">
                Beställda undersökningar ({s.ordered_items.length})
              </h2>
            </div>
            {grouped.length === 0 ? (
              <p className="text-[13px] text-[#94A3B8]">Inga undersökningar beställdes.</p>
            ) : (
              <div className="space-y-4">
                {grouped.map(({ section, items }) => (
                  <div key={section}>
                    <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-1.5">
                      {SECTION_TITLES[section]}
                    </p>
                    <div className="space-y-1.5">
                      {items.map((it) => (
                        <div key={it.key} className="text-[13px]">
                          <span className="font-semibold text-[#1d3557]">{it.label}</span>
                          {it.sub_items && it.sub_items.length > 0 ? (
                            <div className="mt-1 pl-3 space-y-0.5">
                              {it.sub_items.map((sub) => (
                                <div key={sub.label} className="flex justify-between gap-3">
                                  <span className="text-[12px] text-[#94A3B8]">{sub.label}</span>
                                  <span className="text-[12px] font-mono text-[#1d3557]">{sub.value}</span>
                                </div>
                              ))}
                            </div>
                          ) : it.value ? (
                            <span className="text-[#1d3557]/70 font-mono">
                              {" "}
                              — {it.value}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right column: full transcript */}
        <div className="bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] flex flex-col overflow-hidden lg:h-[calc(100dvh-140px)] lg:sticky lg:top-6">
          <div className="px-5 py-4 border-b border-[#1d3557]/[0.04]">
            <h2 className="text-[15px] font-bold text-[#1d3557]">
              Chatt ({s.messages.length} meddelanden)
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto p-5">
            {s.messages.length === 0 ? (
              <p className="text-[13px] text-[#94A3B8] text-center py-8">Inga meddelanden.</p>
            ) : (
              s.messages.map((m) => (
                <ChatBubble
                  key={m.id}
                  role={m.role}
                  content={m.content}
                  timestamp={fmtTime(m.created_at)}
                />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SubmissionField({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <p className="text-[11px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-0.5">
        {label}
      </p>
      <p className="text-[13px] text-[#1d3557]/85 whitespace-pre-wrap">{value || "—"}</p>
    </div>
  );
}
