"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search, X, Loader2 } from "lucide-react";
import { UNIVERSITIES, STUDY_TERMS } from "@/lib/study-options";

const FILTER_KEYS = ["q", "university", "term", "plan", "active", "registered", "sort"];

const PLAN_OPTS = [
  { v: "", l: "Alla planer" },
  { v: "free", l: "Gratis" },
  { v: "pro", l: "Pro" },
  { v: "institution", l: "Institution" },
];
const ACTIVE_OPTS = [
  { v: "", l: "Aktiv: alla" },
  { v: "today", l: "Aktiv idag" },
  { v: "7d", l: "Aktiv ≤ 7 dgr" },
  { v: "30d", l: "Aktiv ≤ 30 dgr" },
  { v: "inactive30d", l: "Inaktiv > 30 dgr" },
];
const REGISTERED_OPTS = [
  { v: "", l: "Registrerad: alla" },
  { v: "today", l: "Reg. idag" },
  { v: "7d", l: "Reg. ≤ 7 dgr" },
  { v: "30d", l: "Reg. ≤ 30 dgr" },
];
const SORT_OPTS = [
  { v: "registered_desc", l: "Senast registrerad" },
  { v: "registered_asc", l: "Först registrerad" },
  { v: "active_desc", l: "Senast aktiv" },
  { v: "name_asc", l: "Namn A–Ö" },
];

export function UsersFilterBar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const currentQ = searchParams.get("q") ?? "";
  const [search, setSearch] = useState(currentQ);
  const [lastQ, setLastQ] = useState(currentQ);

  // Sync local field when the URL q changes externally (e.g. "Rensa"), using
  // React's "adjust state during render" pattern (no effect → no cascade).
  if (currentQ !== lastQ) {
    setLastQ(currentQ);
    setSearch(currentQ);
  }

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(Array.from(searchParams.entries()));
      if (value) params.set(key, value);
      else params.delete(key);
      const qs = params.toString();
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
    },
    [router, pathname, searchParams]
  );

  // Debounce the text search into the URL.
  useEffect(() => {
    if (search === currentQ) return;
    const t = setTimeout(() => setParam("q", search), 300);
    return () => clearTimeout(t);
  }, [search, currentQ, setParam]);

  const get = (k: string) => searchParams.get(k) ?? "";
  const hasFilters = FILTER_KEYS.some((k) => searchParams.get(k));

  const clearAll = () =>
    startTransition(() => router.replace(pathname, { scroll: false }));

  const selectCls =
    "px-3 py-2 bg-white border border-[#1d3557]/[0.1] rounded-lg text-[12.5px] text-[#1d3557] focus:outline-none focus:border-[#457b9d]/50 cursor-pointer";

  return (
    <div
      className={`bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] p-4 mb-5 transition-opacity ${
        pending ? "opacity-70" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          {pending ? (
            <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#457b9d] animate-spin" strokeWidth={1.5} />
          ) : (
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94A3B8]" strokeWidth={1.5} />
          )}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Sök namn eller e-post…"
            className="w-full pl-9 pr-3 py-2 bg-[#F9FAFB] border border-[#1d3557]/[0.08] rounded-lg text-[13px] text-[#1d3557] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#457b9d]/50"
          />
        </div>

        {/* University */}
        <select value={get("university")} onChange={(e) => setParam("university", e.target.value)} className={selectCls}>
          <option value="">Alla universitet</option>
          {UNIVERSITIES.map((u) => (
            <option key={u} value={u}>{u}</option>
          ))}
        </select>

        {/* Term */}
        <select value={get("term")} onChange={(e) => setParam("term", e.target.value)} className={selectCls}>
          <option value="">Alla terminer</option>
          {STUDY_TERMS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>

        {/* Plan */}
        <select value={get("plan")} onChange={(e) => setParam("plan", e.target.value)} className={selectCls}>
          {PLAN_OPTS.map((o) => (
            <option key={o.v} value={o.v}>{o.l}</option>
          ))}
        </select>

        {/* Active window */}
        <select value={get("active")} onChange={(e) => setParam("active", e.target.value)} className={selectCls}>
          {ACTIVE_OPTS.map((o) => (
            <option key={o.v} value={o.v}>{o.l}</option>
          ))}
        </select>

        {/* Registered window */}
        <select value={get("registered")} onChange={(e) => setParam("registered", e.target.value)} className={selectCls}>
          {REGISTERED_OPTS.map((o) => (
            <option key={o.v} value={o.v}>{o.l}</option>
          ))}
        </select>

        {/* Sort */}
        <select value={get("sort") || "registered_desc"} onChange={(e) => setParam("sort", e.target.value)} className={selectCls}>
          {SORT_OPTS.map((o) => (
            <option key={o.v} value={o.v}>Sortera: {o.l}</option>
          ))}
        </select>

        {hasFilters && (
          <button
            onClick={clearAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-semibold text-[#64748B] hover:text-[#1d3557] hover:bg-[#F9FAFB] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2} />
            Rensa
          </button>
        )}
      </div>
    </div>
  );
}
