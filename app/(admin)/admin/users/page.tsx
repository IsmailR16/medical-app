import type { Metadata } from "next";
import { getAdminUsers } from "@/lib/db/admin";
import { AdminHeader, Panel, EmptyRow, fmtDate, fmtDateTime } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Användare" };
export const dynamic = "force-dynamic";

const PLAN_LABEL: Record<string, string> = {
  free: "Gratis",
  pro: "Pro",
  institution: "Institution",
};

export default async function AdminUsersPage() {
  const users = await getAdminUsers(200);

  return (
    <div className="p-5 md:p-8 max-w-[1400px] mx-auto">
      <AdminHeader title="Användare" subtitle={`${users.length} senaste (max 200)`} />

      <Panel>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[#94A3B8] border-b border-[#1d3557]/[0.04]">
                <th className="px-5 py-3 font-semibold">E-post</th>
                <th className="px-5 py-3 font-semibold">Namn</th>
                <th className="px-5 py-3 font-semibold">Plan</th>
                <th className="px-5 py-3 font-semibold">Studier</th>
                <th className="px-5 py-3 font-semibold">Senast aktiv</th>
                <th className="px-5 py-3 font-semibold">Registrerad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1d3557]/[0.04]">
              {users.length === 0 ? (
                <EmptyRow colSpan={6} text="Inga användare ännu." />
              ) : (
                users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-[#F9FAFB] transition-colors">
                    <td className="px-5 py-3 text-[13px] text-[#1d3557] font-medium">{u.email}</td>
                    <td className="px-5 py-3 text-[13px] text-[#1d3557]">{u.full_name ?? "—"}</td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-semibold border bg-[#457b9d]/[0.06] text-[#457b9d] border-[#457b9d]/20">
                        {PLAN_LABEL[u.plan] ?? u.plan}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-[12px] text-[#64748B]">
                      {u.university ? `${u.university}${u.study_term ? ` · ${u.study_term}` : ""}` : "—"}
                    </td>
                    <td className="px-5 py-3 text-[12px] text-[#94A3B8]">{fmtDateTime(u.last_login_at)}</td>
                    <td className="px-5 py-3 text-[12px] text-[#94A3B8]">{fmtDate(u.created_at)}</td>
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
