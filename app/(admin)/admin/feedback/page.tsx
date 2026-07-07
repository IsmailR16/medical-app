import type { Metadata } from "next";
import Link from "next/link";
import { getAdminFeedback, type FeedbackStatus } from "@/lib/db/admin";
import { AdminHeader, Panel, fmtDateTime } from "@/components/admin/ui";
import { FeedbackStatusControl } from "@/components/admin/FeedbackStatusControl";
import { FileText, ClipboardCheck, ExternalLink, MessagesSquare } from "lucide-react";

export const metadata: Metadata = { title: "Feedback" };
export const dynamic = "force-dynamic";

const FILTERS: { id: FeedbackStatus | "all"; label: string }[] = [
  { id: "all", label: "Alla" },
  { id: "new", label: "Nya" },
  { id: "in_progress", label: "Pågår" },
  { id: "resolved", label: "Lösta" },
];

const CATEGORY_LABEL: Record<string, string> = {
  bug: "Bugg",
  suggestion: "Förslag",
  question: "Fråga",
  other: "Annat",
};

interface PageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function AdminFeedbackPage({ searchParams }: PageProps) {
  const { status } = await searchParams;
  const active = (["new", "in_progress", "resolved"].includes(status ?? "") ? status : "all") as
    | FeedbackStatus
    | "all";

  const feedback = await getAdminFeedback(active === "all" ? undefined : active);

  return (
    <div className="p-5 md:p-8 max-w-[1000px] mx-auto">
      <AdminHeader
        title="Feedback"
        subtitle="Användarnas återkoppling — hoppa direkt till fallet eller bedömningen den gäller."
      />

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2 mb-5">
        {FILTERS.map((f) => (
          <Link
            key={f.id}
            href={f.id === "all" ? "/admin/feedback" : `/admin/feedback?status=${f.id}`}
            className={`px-3.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-all duration-200 ${
              active === f.id
                ? "bg-[#1d3557] text-white border-[#1d3557]"
                : "bg-white text-[#64748B] border-[#1d3557]/[0.08] hover:border-[#1d3557]/[0.16]"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {feedback.length === 0 ? (
        <Panel>
          <p className="text-[13px] text-[#94A3B8] text-center py-12">Ingen feedback här.</p>
        </Panel>
      ) : (
        <div className="space-y-3">
          {feedback.map((f) => (
            <div
              key={f.id}
              className="bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] p-5"
            >
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide bg-[#457b9d]/[0.08] text-[#457b9d]">
                  {CATEGORY_LABEL[f.category] ?? f.category}
                </span>
                <span className="text-[12px] text-[#1d3557] font-medium">{f.user_email}</span>
                <span className="text-[11px] text-[#94A3B8]">· {fmtDateTime(f.created_at)}</span>
              </div>

              <p className="text-[14px] text-[#1d3557] leading-relaxed whitespace-pre-wrap">
                {f.message}
              </p>

              {/* Jump links — the feedback→fix loop */}
              {(f.session_id || f.case_id || f.evaluation_id || f.url) && (
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  {f.session_id && (
                    <Link
                      href={`/admin/sessions/${f.session_id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#457b9d]/[0.08] border border-[#457b9d]/20 text-[#457b9d] hover:bg-[#457b9d]/[0.14] transition-all"
                    >
                      <MessagesSquare className="w-3.5 h-3.5" strokeWidth={1.5} />
                      Öppna sessionen
                    </Link>
                  )}
                  {f.case_id && (
                    <Link
                      href={`/admin/cases/${f.case_id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.14] transition-all"
                    >
                      <FileText className="w-3.5 h-3.5" strokeWidth={1.5} />
                      {f.case_title ? `Fall: ${f.case_title}` : "Öppna fallet"}
                    </Link>
                  )}
                  {f.evaluation_id && (
                    <Link
                      href={`/admin/evaluations/${f.evaluation_id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.14] transition-all"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                      Justera bedömningen
                    </Link>
                  )}
                  {f.url && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                      <ExternalLink className="w-3 h-3" strokeWidth={1.5} />
                      {f.url}
                    </span>
                  )}
                </div>
              )}

              <FeedbackStatusControl
                id={f.id}
                initialStatus={f.status}
                initialNotes={f.admin_notes}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
