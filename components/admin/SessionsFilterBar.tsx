"use client";

import type { CaseOption } from "@/lib/db/admin";
import {
  useFilterParams,
  FilterBarShell,
  FilterSearch,
  FilterSelect,
  ClearFiltersButton,
} from "./filter-utils";

const STATUS_OPTS = [
  { v: "", l: "Alla statusar" },
  { v: "active", l: "Pågående" },
  { v: "submitted", l: "Inskickad" },
  { v: "evaluated", l: "Utvärderad" },
];
const STARTED_OPTS = [
  { v: "", l: "Startad: alla" },
  { v: "today", l: "Startad idag" },
  { v: "7d", l: "Startad ≤ 7 dgr" },
  { v: "30d", l: "Startad ≤ 30 dgr" },
];
const SORT_OPTS = [
  { v: "started_desc", l: "Senast startad" },
  { v: "started_asc", l: "Först startad" },
];

const KEYS = ["q", "case", "status", "started", "sort"];

export function SessionsFilterBar({ cases }: { cases: CaseOption[] }) {
  const f = useFilterParams();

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

      <FilterSelect value={f.get("status")} onChange={(v) => f.setParam("status", v)}>
        {STATUS_OPTS.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </FilterSelect>

      <FilterSelect value={f.get("started")} onChange={(v) => f.setParam("started", v)}>
        {STARTED_OPTS.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </FilterSelect>

      <FilterSelect value={f.get("sort") || "started_desc"} onChange={(v) => f.setParam("sort", v)}>
        {SORT_OPTS.map((o) => (
          <option key={o.v} value={o.v}>Sortera: {o.l}</option>
        ))}
      </FilterSelect>

      {f.hasAny(KEYS) && <ClearFiltersButton onClick={f.clearAll} />}
    </FilterBarShell>
  );
}
