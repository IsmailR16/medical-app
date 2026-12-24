import { getSessionCosts, type SessionCost } from "@/lib/db/costs";
import { LIVE_RATES, PRICING_VERSION } from "@/lib/costs/pricing";
import { Panel } from "./ui";

// Keep sub-öre request costs visible. Round only for display, after aggregation.
export function cost(value: number) {
  if (value > 0 && value < 0.0001) return "< 0,0001";
  return value.toLocaleString("sv-SE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: value < 1 ? 4 : 2,
  });
}

export function duration(seconds: number) {
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function UsageNote({ provisional, missing }: { provisional: number; missing: number }) {
  if (!provisional && !missing) return null;
  return (
    <p className="text-[13px] text-amber-900 bg-amber-50 rounded-xl px-4 py-3">
      {provisional > 0 && `Kostnaden är preliminär för ${provisional} röstsamtal där den totala samtalstiden ännu är okänd. `}
      {missing > 0 && `För ${missing} anrop saknas användningsdata. De ingår inte i kostnaden.`}
    </p>
  );
}

const operations: Record<SessionCost["operation"], string> = {
  interview: "Textintervju",
  grading_area: "Bedömning per område",
  grading_meta: "Helhetsbedömning",
  voice: "Röstintervju",
};

export async function SessionCostSummary({ sessionId }: { sessionId: string }) {
  const rows = await getSessionCosts(sessionId);
  if (!rows?.length) {
    return (
      <p className="mb-5 text-[13px] text-slate-600">
        {rows ? "Inga AI-kostnader har registrerats för den här sessionen." : "AI-kostnaderna kunde inte hämtas."}
      </p>
    );
  }

  const sum = (field: "cost_sek" | "cost_usd" | "requests" | "missing" | "provisional") =>
    rows.reduce((total, row) => total + row[field], 0);
  const missing = sum("missing");
  const provisional = sum("provisional");
  return (
    <Panel className="mb-6">
      <details>
        <summary className="cursor-pointer px-5 py-4 text-[14px] font-bold text-[#1d3557]">
          AI-kostnad för hela sessionen · {missing === sum("requests")
            ? "Uppgift saknas"
            : `${cost(sum("cost_sek"))} kr (${cost(sum("cost_usd"))} USD)`}
          {!!(provisional || missing) && <span className="ml-2 text-amber-800 text-xs">Ofullständigt underlag</span>}
        </summary>
        <div className="px-5 pb-4 space-y-3">
          <UsageNote provisional={provisional} missing={missing} />
          <div className="overflow-x-auto">
            <table className="w-full text-right text-[13px] text-[#1d3557] tabular-nums">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-500">
                  {["Moment", "Anrop", "Användning", "Kurs (kr/USD)", "USD", "SEK"].map((label) => (
                    <th key={label} scope="col" className="p-2 first:text-left font-semibold whitespace-nowrap">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={[r.operation, r.model, r.sek_per_usd, r.pricing_version].join("/")}
                    className="border-t border-slate-100 whitespace-nowrap">
                    <th scope="row" className="p-2 text-left font-semibold">
                      {operations[r.operation]}
                      <span className="block text-xs font-normal text-slate-600">{r.model} · {r.pricing_version}</span>
                    </th>
                    <td className="p-2">
                      {r.requests}
                      {r.provisional > 0 && <span className="block text-xs text-amber-800">{r.provisional} prelim.</span>}
                      {r.missing > 0 && <span className="block text-xs text-amber-800">{r.missing} utan data</span>}
                    </td>
                    <td className="p-2">
                      {r.missing === r.requests ? "—" : r.operation === "voice" ? (
                        <>
                          {duration(r.active_seconds)} aktiv tid
                          <span className="block text-xs text-slate-600">{duration(r.standby_seconds)} i vänteläge</span>
                        </>
                      ) : (
                        <>
                          {r.input_tokens.toLocaleString("sv-SE")} in · {r.output_tokens.toLocaleString("sv-SE")} ut
                          <span className="block text-xs text-slate-600">varav {r.cached_tokens.toLocaleString("sv-SE")} in från cache</span>
                        </>
                      )}
                    </td>
                    <td className="p-2">{r.sek_per_usd.toLocaleString("sv-SE", { maximumFractionDigits: 6 })}</td>
                    <td className="p-2">{r.missing === r.requests ? "—" : cost(r.cost_usd)}</td>
                    <td className="p-2 font-semibold">{r.missing === r.requests ? "—" : cost(r.cost_sek)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-600">
            Beräknat med OpenAI:s listpriser och den sparade växelkursen för varje anrop.
            För text och bedömning visas antal token.
            {rows.some((r) => r.operation === "voice" && r.pricing_version === PRICING_VERSION)
              && ` Nuvarande minimikostnad för röst motsvarar ${LIVE_RATES.minimum_seconds} sekunder per startat samtal.`}
          </p>
        </div>
      </details>
    </Panel>
  );
}
