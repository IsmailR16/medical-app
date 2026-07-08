"use client";

import type { CaseOption } from "@/lib/db/admin";
import {
  useFilterParams,
  FilterBarShell,
  FilterSearch,
  FilterSelect,
  ClearFiltersButton,
} from "./filter-utils";

const GRADE_OPTS = [
  { v: "", l: "Alla betyg" },
  { v: "Excellent", l: "Excellent" },
  { v: "Good Pass", l: "Good Pass" },
  { v: "Clear Pass", l: "Clear Pass" },
  { v: "Borderline", l: "Borderline" },
  { v: "Clear Fail", l: "Clear Fail" },
];
const DX_OPTS = [
  { v: "", l: "Diagnos: alla" },
  { v: "yes", l: "Rätt diagnos" },
  { v: "no", l: "Fel diagnos" },
];
const CREATED_OPTS = [
  { v: "", l: "Datum: alla" },
  { v: "today", l: "Idag" },
  { v: "7d", l: "≤ 7 dgr" },
  { v: "30d", l: "≤ 30 dgr" },
];
const SORT_OPTS = [
  { v: "created_desc", l: "Senaste" },
  { v: "score_desc", l: "Poäng hög→låg" },
  { v: "score_asc", l: "Poäng låg→hög" },
];

const KEYS = ["q", "case", "grade", "dx", "edited", "created", "sort"];

export function EvaluationsFilterBar({ cases }: { cases: CaseOption[] }) {
  const f = useFilterParams();
  const editedOn = f.get("edited") === "1";

  return (
    <FilterBarShell pending={f.pending}>
      <FilterSearch placeholder="Sök användare (e-post)…" pending={f.pending} get={f.get} setParam={f.setParam} />

      <FilterSelect value={f.get("case")} onChange={(v) => f.setParam("case", v)}>
        <option value="">Alla fall</option>
        {cases.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </FilterSelect>

      <FilterSelect value={f.get("grade")} onChange={(v) => f.setParam("grade", v)}>
        {GRADE_OPTS.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </FilterSelect>

      <FilterSelect value={f.get("dx")} onChange={(v) => f.setParam("dx", v)}>
        {DX_OPTS.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </FilterSelect>

      <FilterSelect value={f.get("created")} onChange={(v) => f.setParam("created", v)}>
        {CREATED_OPTS.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </FilterSelect>

      <FilterSelect value={f.get("sort") || "created_desc"} onChange={(v) => f.setParam("sort", v)}>
        {SORT_OPTS.map((o) => (
          <option key={o.v} value={o.v}>Sortera: {o.l}</option>
        ))}
      </FilterSelect>

      <label className="inline-flex items-center gap-2 px-2 text-[12.5px] text-[#1d3557] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={editedOn}
          onChange={(e) => f.setParam("edited", e.target.checked ? "1" : "")}
          className="w-4 h-4 accent-[#457b9d] cursor-pointer"
        />
        Endast justerade
      </label>

      {f.hasAny(KEYS) && <ClearFiltersButton onClick={f.clearAll} />}
    </FilterBarShell>
  );
}
