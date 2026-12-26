import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cost, duration, UsageNote } from "@/components/admin/CostSummary";
import { AdminHeader, EmptyRow, LinkPill, Panel } from "@/components/admin/ui";
import { firstParam, pickParam } from "@/lib/admin/params";
import { sekPerUsd } from "@/lib/costs/pricing";
import { voiceLimits } from "@/lib/voice/interview";
import { getAdminCosts, type CostGroup, type CostPeriod, type CostRow, type CostTotals } from "@/lib/db/costs";

export const metadata: Metadata = { title: "AI-kostnader" };
export const dynamic = "force-dynamic";

const periods: Record<CostPeriod, string> = {
  today: "Idag",
  "7d": "Senaste 7 dagarna",
  "30d": "Senaste 30 dagarna",
  month: "Den här månaden",
  all: "Sedan mätstart",
};
const groups: Record<CostGroup, string> = { session: "Sessioner", case: "Fall", user: "Användare" };
const fieldClass = "rounded-lg border border-[#1d3557]/15 px-3 py-2 text-[13px] text-[#1d3557] bg-white";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AdminCostsPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const limits = voiceLimits();
  const group = pickParam<CostGroup>(firstParam(sp.group), Object.keys(groups)) ?? "session";
  const period = pickParam<CostPeriod>(firstParam(sp.period), Object.keys(periods)) ?? "month";
  const search = firstParam(sp.q)?.trim().slice(0, 100) ?? "";
  const pageParam = Number(firstParam(sp.page));
  const page = Number.isSafeInteger(pageParam) && pageParam > 0 && pageParam <= 1_000_000 ? pageParam : 1;
  const report = await getAdminCosts({ period, group, search, page });
  const href = (nextGroup: string, nextPage = 1) => {
    const query = new URLSearchParams({ period, group: nextGroup });
    if (search) query.set("q", search);
    if (nextPage > 1) query.set("page", String(nextPage));
    return "/admin/costs?" + query;
  };
  const pages = report ? Math.max(1, Math.ceil(report.count / report.pageSize)) : 1;
  if (report && page > pages) redirect(href(group, pages));

  return (
    <div className="p-5 md:p-8 max-w-[1400px] mx-auto">
      <AdminHeader title="AI-kostnader" subtitle="Beräknade kostnader för registrerade anrop till OpenAI. Perioder och tider anges i UTC." />
      <form key={period + "/" + search} method="get" action="/admin/costs" className="flex flex-wrap gap-2 mb-5">
        <input type="hidden" name="group" value={group} />
        <select name="period" aria-label="Period" defaultValue={period} className={fieldClass}>
          {Object.entries(periods).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <input type="search" name="q" defaultValue={search} maxLength={100} placeholder="Fall, e-post eller sessions-ID…"
          aria-label="Sök på fall, e-post eller sessions-ID" className={fieldClass + " flex-1 min-w-44"} />
        <button type="submit" className="cursor-pointer rounded-lg px-4 py-2 bg-[#1d3557] hover:bg-[#294871] text-[13px] font-semibold text-white">
          Visa
        </button>
        {(search || period !== "month") && <LinkPill href="/admin/costs">Rensa</LinkPill>}
      </form>

      {!report ? (
        <p role="alert" className="text-sm text-amber-900 bg-amber-50 rounded-xl p-4">
          Kostnaderna kunde inte hämtas. Kontrollera databasanslutningen och att migrering 012 har körts.
        </p>
      ) : (
        <div className="space-y-5">
          <CostOverview totals={report.totals} />
          {period === "month" && !search && <MonthlyBudget totals={report.totals} />}
          {period === "month" && !search && (
            <p className="text-[13px] leading-relaxed text-slate-600">
              {limits ? <>
                <strong>Röstsamtal</strong> · {cost(report.totals.voice_sek)} kr registrerat av {cost(limits.budget)} kr.
                Varje student har högst {limits.minutes} minuter per månad. Nya samtal begränsas även av
                reserverad tid för pågående eller obekräftade samtal.
              </> : "Ogiltig inställning för röstgränser. Nya röstsamtal är spärrade."}
            </p>
          )}
          <UsageNote provisional={report.totals.provisional} missing={report.totals.missing} />
          <Panel>
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <nav aria-label="Gruppera kostnader" className="flex rounded-xl p-1 bg-slate-100">
                {Object.entries(groups).map(([v, label]) => (
                  <Link key={v} href={href(v)} aria-current={group === v ? "page" : undefined}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold ${group === v
                      ? "shadow-sm bg-white text-[#1d3557]" : "text-slate-600 hover:text-[#1d3557]"}`}>
                    {label}
                  </Link>
                ))}
              </nav>
              <span className="text-xs text-slate-600">{report.count.toLocaleString("sv-SE")} träffar · Belopp i kr</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-[13px] text-[#1d3557] tabular-nums">
                <thead>
                  <tr className="bg-slate-50 border-y border-slate-100 text-[11px] uppercase tracking-wide text-slate-600">
                    {[groups[group], "Totalt", ...(group === "session" ? [] : ["Snitt/session"]), "Text", "Röst", "Bedömning", "Senaste anrop"].map((label) => (
                      <th scope="col" key={label} className="first:text-left font-semibold px-4 py-3 whitespace-nowrap">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!report.rows.length && <EmptyRow colSpan={group === "session" ? 6 : 7} text="Inga registrerade anrop matchar filtret." />}
                  {report.rows.map((row) => <CostTableRow key={row.id ?? "deleted"} row={row} group={group} />)}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <nav aria-label="Sidnumrering" className="flex items-center justify-end gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
                {page > 1 && <LinkPill href={href(group, page - 1)}>Föregående</LinkPill>}
                Sida {page} av {pages}
                {page < pages && <LinkPill href={href(group, page + 1)}>Nästa</LinkPill>}
              </nav>
            )}
          </Panel>
          <p className="text-xs leading-relaxed text-slate-600">
            Beloppen bygger på OpenAI:s listpriser och kursen som sparades för varje anrop.
            Nuvarande kalkylkurs är {sekPerUsd().toLocaleString("sv-SE", { maximumFractionDigits: 6 })} kr/USD.
            Fakturan kan avvika. Raderade sessioner ingår i totalsumman men räknas inte i snittet.
          </p>
        </div>
      )}
    </div>
  );
}

function MonthlyBudget({ totals }: { totals: CostTotals }) {
  const budget = Number(process.env.AI_MONTHLY_BUDGET_SEK);
  if (!Number.isFinite(budget) || budget <= 0 || !totals.requests || totals.requests === totals.missing) return null;
  const used = totals.cost_sek / budget;
  const balance = budget - totals.cost_sek;
  return (
    <Panel className="p-5 text-[13px] text-[#1d3557] tabular-nums">
      <div className="flex flex-wrap justify-between gap-2 font-semibold">
        <h2>Månadsbudget · {cost(budget)} kr</h2>
        <span className={used >= 1 ? "text-red-700" : used >= 0.8 ? "text-amber-800" : ""}>
          {used.toLocaleString("sv-SE", { style: "percent", maximumFractionDigits: 1 })} använt ·{" "}
          {cost(Math.abs(balance))} kr {balance < 0 ? "över budget" : "kvar"}
        </span>
      </div>
      <div aria-hidden className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full ${used >= 1 ? "bg-red-600" : used >= 0.8 ? "bg-amber-500" : "bg-teal-600"}`}
          style={{ width: Math.min(100, used * 100) + "%" }} />
      </div>
      <p className="mt-2 text-xs text-slate-600">Den totala AI-budgeten är vägledande. Röstsamtal har en separat gräns.</p>
    </Panel>
  );
}

function CostOverview({ totals: t }: { totals: CostTotals }) {
  const amounts = [
    { label: "Textintervju", value: t.interview_sek, color: "bg-[#457b9d]" },
    { label: "Röstintervju", value: t.voice_sek, color: "bg-teal-600", seconds: t.voice_seconds },
    { label: "Bedömning", value: t.grading_sek, color: "bg-[#1d3557]" },
  ];
  const known = t.requests > t.missing;
  return (
    <Panel className="p-5 flex flex-wrap items-center gap-6 text-[#1d3557] tabular-nums">
      <div>
        <h2 className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">Kostnad för urvalet</h2>
        <p className="text-2xl font-extrabold tracking-tight mt-1">
          {known ? `${cost(t.cost_sek)} kr` : "—"}
          {known && <span className="ml-3 text-sm text-slate-600 font-medium">{cost(t.cost_usd)} USD</span>}
        </p>
        <p className="text-xs text-slate-600 mt-1">
          {t.sessions.toLocaleString("sv-SE")} {t.sessions === 1 ? "session" : "sessioner"} · {t.requests.toLocaleString("sv-SE")} anrop
          {t.requests > 0 && <span className="block mt-1">Bekräftad användning för {(t.requests - t.missing - t.provisional).toLocaleString("sv-SE")} anrop</span>}
        </p>
      </div>
      <div className="flex-1 min-w-[min(100%,330px)]">
        <div className="flex gap-4 justify-between flex-wrap">
          {amounts.map((a) => (
            <div key={a.label}>
              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${a.color}`} />{a.label}
              </p>
              <p className="font-bold mt-1">{known ? `${cost(a.value)} kr` : "—"}</p>
              {!!a.seconds && <p className="text-xs text-slate-600">{duration(a.seconds)}</p>}
            </div>
          ))}
        </div>
        <div aria-hidden className="flex mt-3 rounded-full h-2 overflow-hidden bg-slate-100">
          {t.cost_sek > 0 && amounts.map((a) => <span key={a.label} className={a.color} style={{ width: `${a.value / t.cost_sek * 100}%` }} />)}
        </div>
      </div>
    </Panel>
  );
}

function CostTableRow({ row: r, group }: { row: CostRow; group: CostGroup }) {
  const href = group === "session" ? `/admin/sessions/${r.id}`
    : group === "case" ? `/admin/sessions?case=${r.id}`
    : `/admin/sessions?q=${encodeURIComponent(r.user_email ?? "")}`;
  const amount = (value: number) => r.requests > r.missing ? cost(value) : "—";
  return (
    <tr className="hover:bg-slate-50 whitespace-nowrap">
      <th scope="row" className="px-4 py-3 text-left font-semibold whitespace-normal min-w-52 max-w-80 wrap-anywhere">
        {r.id ? (
          <Link className="hover:underline text-[#386987]" href={href}>
            {group === "user" ? r.user_email : r.case_title}
            {group === "session" && <span className="block text-xs text-slate-600 font-normal">{r.user_email}</span>}
          </Link>
        ) : "Raderade sessioner"}
        <span className="block font-normal text-xs text-slate-600 mt-1">
          {group !== "session" && r.id && `${r.sessions} ${r.sessions === 1 ? "session" : "sessioner"} · `}{r.requests} anrop
          {r.provisional > 0 && <span className="text-amber-800"> · {r.provisional} prelim.</span>}
          {r.missing > 0 && <span className="text-amber-800"> · {r.missing} utan data</span>}
        </span>
      </th>
      <td className="px-4 py-3 font-bold">{amount(r.cost_sek)}</td>
      {group !== "session" && <td className="px-4 py-3">{r.id && r.sessions ? amount(r.cost_sek / r.sessions) : "—"}</td>}
      <td className="px-4 py-3">{amount(r.interview_sek)}</td>
      <td className="px-4 py-3">
        {amount(r.voice_sek)}
        {r.voice_seconds > 0 && <span className="block text-xs text-slate-600">{duration(r.voice_seconds)}</span>}
      </td>
      <td className="px-4 py-3">{amount(r.grading_sek)}</td>
      <td className="px-4 py-3 text-xs text-slate-600">
        {new Date(r.last_at).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "UTC" })}
      </td>
    </tr>
  );
}
