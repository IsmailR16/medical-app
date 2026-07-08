import type { Metadata } from "next";
import {
  getAdminUsers,
  type AdminUserFilters,
  type ActiveWithin,
  type RegisteredWithin,
  type UsersSort,
} from "@/lib/db/admin";
import { AdminHeader, Panel, EmptyRow, fmtDate, fmtDateTime } from "@/components/admin/ui";
import { UsersFilterBar } from "@/components/admin/UsersFilterBar";
import { sanitizeUniversity, sanitizeStudyTerm } from "@/lib/study-options";

export const metadata: Metadata = { title: "Användare" };
export const dynamic = "force-dynamic";

const PLAN_LABEL: Record<string, string> = {
  free: "Gratis",
  pro: "Pro",
  institution: "Institution",
};

const PLAN_VALUES = ["free", "pro", "institution"];
const ACTIVE_VALUES = ["today", "7d", "30d", "inactive30d"];
const REGISTERED_VALUES = ["today", "7d", "30d"];
const SORT_VALUES = ["registered_desc", "registered_asc", "active_desc", "name_asc"];

const RESULT_LIMIT = 200;

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Return v only if it's in the allowlist (junk searchParams → undefined). */
function pick<T extends string>(
  v: string | undefined,
  allowed: readonly string[]
): T | undefined {
  return v && allowed.includes(v) ? (v as T) : undefined;
}

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminUsersPage({ searchParams }: PageProps) {
  const sp = await searchParams;

  const filters: AdminUserFilters = {
    q: first(sp.q)?.slice(0, 100) || undefined,
    university: sanitizeUniversity(first(sp.university)) ?? undefined,
    studyTerm: sanitizeStudyTerm(first(sp.term)) ?? undefined,
    plan: pick(first(sp.plan), PLAN_VALUES),
    activeWithin: pick<ActiveWithin>(first(sp.active), ACTIVE_VALUES),
    registeredWithin: pick<RegisteredWithin>(first(sp.registered), REGISTERED_VALUES),
    sort: pick<UsersSort>(first(sp.sort), SORT_VALUES),
  };

  const users = await getAdminUsers(filters, RESULT_LIMIT);
  const capped = users.length === RESULT_LIMIT;

  return (
    <div className="p-5 md:p-8 max-w-[1400px] mx-auto">
      <AdminHeader
        title="Användare"
        subtitle={`${users.length} träffar${capped ? ` (max ${RESULT_LIMIT} — förfina filtret för fler)` : ""}`}
      />

      <UsersFilterBar />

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
                <EmptyRow colSpan={6} text="Inga användare matchar filtret." />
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
