import type { Metadata } from "next";
import Link from "next/link";
import { getAdminOverview, getAdminSessions, getAdminFeedback } from "@/lib/db/admin";
import { AdminHeader, MetricCard, Panel, EmptyRow, fmtDateTime } from "@/components/admin/ui";
import { SessionStatusBadge } from "@/components/dashboard/SessionStatusBadge";
import { getScoreBarColor } from "@/lib/ui/scores";
import type { Grade } from "@/lib/ai/patient";

export const metadata: Metadata = { title: "Översikt" };

// Admin numbers should be fresh on each visit.
export const dynamic = "force-dynamic";

const GRADE_ORDER: Grade[] = ["Excellent", "Good Pass", "Clear Pass", "Borderline", "Clear Fail"];
// Percentage floor per band → reuse the shared score-tier colour scale.
const GRADE_PCT: Record<Grade, number> = {
  Excellent: 70,
  "Good Pass": 60,
  "Clear Pass": 50,
  Borderline: 30,
  "Clear Fail": 0,
};

export default async function AdminOverviewPage() {
  const [o, recentSessions, openFeedback] = await Promise.all([
    getAdminOverview(),
    getAdminSessions({}, 6),
    getAdminFeedback("new"),
  ]);

  const maxGrade = Math.max(1, ...GRADE_ORDER.map((g) => o.evaluations.gradeDistribution[g]));
  const planLabel = (p: string) => ({ free: "Gratis", pro: "Pro", institution: "Institution" }[p] ?? p);

  return (
    <div className="p-5 md:p-8 max-w-[1400px] mx-auto">
      <AdminHeader
        title="Översikt"
        subtitle="Allt som händer i Diagnostika, i realtid."
      />

      {/* Users */}
      <h2 className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-3">
        Användare
      </h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <MetricCard label="Totalt" value={o.users.total} />
        <MetricCard label="Aktiva idag" value={o.users.activeToday} sub={`${o.users.active7d} senaste 7 dgr`} />
        <MetricCard label="Nya idag" value={o.users.newToday} sub={`${o.users.new7d} senaste 7 dgr`} />
        <MetricCard
          label="Plan-fördelning"
          value={`${o.users.planCounts.pro ?? 0} Pro`}
          sub={Object.entries(o.users.planCounts).map(([p, n]) => `${n} ${planLabel(p)}`).join(" · ")}
        />
      </div>

      {/* Sessions + Evaluations */}
      <h2 className="text-[12px] font-semibold text-[#94A3B8] uppercase tracking-[0.1em] mb-3">
        Sessioner &amp; utvärderingar
      </h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <MetricCard label="Sessioner totalt" value={o.sessions.total} sub={`${o.sessions.active} pågående`} />
        <MetricCard label="Startade idag" value={o.sessions.startedToday} sub={`${o.sessions.started7d} senaste 7 dgr`} />
        <MetricCard label="Utvärderingar" value={o.evaluations.total} sub={`snitt ${o.evaluations.avgScorePct}%`} />
        <MetricCard label="Rätt diagnos" value={`${o.evaluations.diagnosisCorrectPct}%`} sub="av alla utvärderingar" />
      </div>

      {/* Cases + feedback */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
        <MetricCard label="Fall" value={o.cases.total} sub={`${o.cases.published} publicerade`} />
        <MetricCard label="Öppen feedback" value={o.feedback.open} sub={`${o.feedback.total} totalt`} />
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Grade distribution */}
        <Panel title="Betygsfördelning">
          <div className="p-5 space-y-3">
            {o.evaluations.total === 0 ? (
              <p className="text-[13px] text-[#94A3B8] text-center py-6">Inga utvärderingar ännu.</p>
            ) : (
              GRADE_ORDER.map((g) => {
                const n = o.evaluations.gradeDistribution[g];
                return (
                  <div key={g} className="flex items-center gap-3">
                    <span className="text-[12px] text-[#1d3557] w-24 shrink-0">{g}</span>
                    <div className="flex-1 h-2 rounded-full bg-[#1d3557]/[0.04] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${getScoreBarColor(GRADE_PCT[g])}`}
                        style={{ width: `${(n / maxGrade) * 100}%` }}
                      />
                    </div>
                    <span className="text-[12px] font-mono font-semibold text-[#1d3557] w-8 text-right">{n}</span>
                  </div>
                );
              })
            )}
          </div>
        </Panel>

        {/* Open feedback */}
        <Panel
          title="Ny feedback"
          action={
            <Link href="/admin/feedback" className="text-[12px] font-semibold text-[#457b9d] hover:text-[#3a6781]">
              Visa alla
            </Link>
          }
        >
          <div className="divide-y divide-[#1d3557]/[0.04]">
            {openFeedback.length === 0 ? (
              <p className="text-[13px] text-[#94A3B8] text-center py-10">Ingen ny feedback.</p>
            ) : (
              openFeedback.slice(0, 5).map((f) => (
                <Link
                  key={f.id}
                  href="/admin/feedback"
                  className="block px-5 py-3 hover:bg-[#F9FAFB] transition-colors"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-[#457b9d]">
                      {f.category}
                    </span>
                    <span className="text-[11px] text-[#94A3B8]">{f.user_email}</span>
                  </div>
                  <p className="text-[13px] text-[#1d3557] line-clamp-2">{f.message}</p>
                </Link>
              ))
            )}
          </div>
        </Panel>
      </div>

      {/* Recent sessions */}
      <div className="mt-6">
        <Panel
          title="Senaste sessioner"
          action={
            <Link href="/admin/sessions" className="text-[12px] font-semibold text-[#457b9d] hover:text-[#3a6781]">
              Visa alla
            </Link>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-[#94A3B8] border-b border-[#1d3557]/[0.04]">
                  <th className="px-5 py-3 font-semibold">Användare</th>
                  <th className="px-5 py-3 font-semibold">Fall</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Startad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1d3557]/[0.04]">
                {recentSessions.length === 0 ? (
                  <EmptyRow colSpan={4} text="Inga sessioner ännu." />
                ) : (
                  recentSessions.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F9FAFB] transition-colors">
                      <td className="px-5 py-3 text-[13px] text-[#1d3557]">{s.user_email}</td>
                      <td className="px-5 py-3 text-[13px] text-[#1d3557] font-medium">{s.case_title}</td>
                      <td className="px-5 py-3"><SessionStatusBadge status={s.status} /></td>
                      <td className="px-5 py-3 text-[12px] text-[#94A3B8]">{fmtDateTime(s.started_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
