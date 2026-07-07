import type { Metadata } from "next";
import Link from "next/link";
import { getAdminEvaluations } from "@/lib/db/admin";
import { AdminHeader, Panel, EmptyRow, fmtDateTime } from "@/components/admin/ui";
import { getGradeBadgeStyle, getScoreTextColor } from "@/lib/ui/scores";
import { Pencil, Check, X } from "lucide-react";

export const metadata: Metadata = { title: "Utvärderingar" };
export const dynamic = "force-dynamic";

export default async function AdminEvaluationsPage() {
  const evals = await getAdminEvaluations(100);

  return (
    <div className="p-5 md:p-8 max-w-[1400px] mx-auto">
      <AdminHeader
        title="Utvärderingar"
        subtitle={`${evals.length} senaste (max 100) · klicka för att justera betyg`}
      />

      <Panel>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[#94A3B8] border-b border-[#1d3557]/[0.04]">
                <th className="px-5 py-3 font-semibold">Användare</th>
                <th className="px-5 py-3 font-semibold">Fall</th>
                <th className="px-5 py-3 font-semibold">Betyg</th>
                <th className="px-5 py-3 font-semibold">Poäng</th>
                <th className="px-5 py-3 font-semibold">Dx</th>
                <th className="px-5 py-3 font-semibold">Datum</th>
                <th className="px-5 py-3 font-semibold text-right">Åtgärd</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1d3557]/[0.04]">
              {evals.length === 0 ? (
                <EmptyRow colSpan={7} text="Inga utvärderingar ännu." />
              ) : (
                evals.map((e) => (
                  <tr key={e.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-5 py-3 text-[13px] text-[#1d3557]">{e.user_email}</td>
                    <td className="px-5 py-3 text-[13px] text-[#1d3557] font-medium">
                      {e.case_title}
                      {e.edited_at && (
                        <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600">
                          <Pencil className="w-3 h-3" strokeWidth={2} /> justerad
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${getGradeBadgeStyle(e.grade)}`}>
                        {e.grade}
                      </span>
                    </td>
                    <td className={`px-5 py-3 text-[13px] font-mono font-semibold ${getScoreTextColor(Math.round(e.total_score * 100))}`}>
                      {Math.round(e.total_score * 100)}%
                    </td>
                    <td className="px-5 py-3">
                      {e.diagnosis_correct ? (
                        <Check className="w-4 h-4 text-emerald-600" strokeWidth={2} />
                      ) : (
                        <X className="w-4 h-4 text-rose-500" strokeWidth={2} />
                      )}
                    </td>
                    <td className="px-5 py-3 text-[12px] text-[#94A3B8]">{fmtDateTime(e.created_at)}</td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/admin/evaluations/${e.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.12] transition-all duration-300"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                        Justera
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
