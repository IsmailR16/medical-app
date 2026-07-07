import type { Metadata } from "next";
import Link from "next/link";
import { getAdminSessions } from "@/lib/db/admin";
import { AdminHeader, Panel, EmptyRow, fmtDateTime } from "@/components/admin/ui";
import { SessionStatusBadge } from "@/components/dashboard/SessionStatusBadge";

export const metadata: Metadata = { title: "Sessioner" };
export const dynamic = "force-dynamic";

export default async function AdminSessionsPage() {
  const sessions = await getAdminSessions(100);

  return (
    <div className="p-5 md:p-8 max-w-[1400px] mx-auto">
      <AdminHeader title="Sessioner" subtitle={`${sessions.length} senaste (max 100)`} />

      <Panel>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[#94A3B8] border-b border-[#1d3557]/[0.04]">
                <th className="px-5 py-3 font-semibold">Användare</th>
                <th className="px-5 py-3 font-semibold">Fall</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Startad</th>
                <th className="px-5 py-3 font-semibold">Inskickad</th>
                <th className="px-5 py-3 font-semibold text-right">Åtgärd</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1d3557]/[0.04]">
              {sessions.length === 0 ? (
                <EmptyRow colSpan={6} text="Inga sessioner ännu." />
              ) : (
                sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-5 py-3 text-[13px] text-[#1d3557]">{s.user_email}</td>
                    <td className="px-5 py-3 text-[13px] text-[#1d3557] font-medium">{s.case_title}</td>
                    <td className="px-5 py-3"><SessionStatusBadge status={s.status} /></td>
                    <td className="px-5 py-3 text-[12px] text-[#94A3B8]">{fmtDateTime(s.started_at)}</td>
                    <td className="px-5 py-3 text-[12px] text-[#94A3B8]">{fmtDateTime(s.submitted_at)}</td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/admin/sessions/${s.id}`}
                        className="inline-flex items-center px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#F9FAFB] border border-[#1d3557]/[0.06] text-[#1d3557] hover:border-[#1d3557]/[0.12] transition-all duration-300"
                      >
                        Öppna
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
