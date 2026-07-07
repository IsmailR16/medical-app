import type { Metadata } from "next";
import Link from "next/link";
import { getAdminCases } from "@/lib/db/admin";
import { AdminHeader, Panel, EmptyRow } from "@/components/admin/ui";
import { getScoreTextColor } from "@/lib/ui/scores";
import { Pencil } from "lucide-react";

export const metadata: Metadata = { title: "Fall" };
export const dynamic = "force-dynamic";

export default async function AdminCasesPage() {
  const cases = await getAdminCases();

  return (
    <div className="p-5 md:p-8 max-w-[1400px] mx-auto">
      <AdminHeader
        title="Fall"
        subtitle={`${cases.length} fall · snittpoäng & auto-fail-frekvens hjälper dig hitta dåliga fall`}
      />

      <Panel>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[#94A3B8] border-b border-[#1d3557]/[0.04]">
                <th className="px-5 py-3 font-semibold">Titel</th>
                <th className="px-5 py-3 font-semibold">Specialitet</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold text-right">Försök</th>
                <th className="px-5 py-3 font-semibold text-right">Snitt</th>
                <th className="px-5 py-3 font-semibold text-right">Rätt dx</th>
                <th className="px-5 py-3 font-semibold text-right">Auto-fail</th>
                <th className="px-5 py-3 font-semibold text-right">Åtgärd</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1d3557]/[0.04]">
              {cases.length === 0 ? (
                <EmptyRow colSpan={8} text="Inga fall ännu." />
              ) : (
                cases.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-5 py-3 text-[13px] text-[#1d3557] font-medium max-w-[280px] truncate" title={c.title}>
                      {c.title}
                    </td>
                    <td className="px-5 py-3 text-[12px] text-[#64748B]">{c.specialty}</td>
                    <td className="px-5 py-3">
                      {c.is_published ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200/50">
                          Publicerad
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border bg-zinc-50 text-zinc-500 border-zinc-200/50">
                          Utkast
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-[13px] font-mono text-[#1d3557] text-right">{c.attempts}</td>
                    <td className={`px-5 py-3 text-[13px] font-mono font-semibold text-right ${c.avgScorePct != null ? getScoreTextColor(c.avgScorePct) : "text-[#94A3B8]"}`}>
                      {c.avgScorePct != null ? `${c.avgScorePct}%` : "—"}
                    </td>
                    <td className="px-5 py-3 text-[13px] font-mono text-[#64748B] text-right">
                      {c.diagnosisCorrectPct != null ? `${c.diagnosisCorrectPct}%` : "—"}
                    </td>
                    <td className={`px-5 py-3 text-[13px] font-mono text-right ${c.autoFailCount > 0 ? "text-rose-600 font-semibold" : "text-[#94A3B8]"}`}>
                      {c.autoFailCount}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/admin/cases/${c.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.12] transition-all duration-300"
                      >
                        <Pencil className="w-3.5 h-3.5" strokeWidth={1.5} />
                        Redigera
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      <p className="text-[12px] text-[#94A3B8] mt-3">
        Uppdaterad senast visas per fall i redigeringsvyn. Klicka <strong>Redigera</strong> för att ändra fallets JSON.
      </p>
    </div>
  );
}
