"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search, X, Loader2 } from "lucide-react";

/**
 * Shared client-side filter plumbing for the admin list pages. Filters live in
 * the URL (searchParams) so they're server-applied, shareable, and work with
 * force-dynamic pages. Used by the sessions + evaluations filter bars.
 */
export function useFilterParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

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

  const get = useCallback((k: string) => searchParams.get(k) ?? "", [searchParams]);
  const clearAll = useCallback(
    () => startTransition(() => router.replace(pathname, { scroll: false })),
    [router, pathname]
  );
  const hasAny = useCallback(
    (keys: string[]) => keys.some((k) => searchParams.get(k)),
    [searchParams]
  );

  return { get, setParam, clearAll, pending, hasAny };
}

export const FILTER_SELECT_CLS =
  "px-3 py-2 bg-white border border-[#1d3557]/[0.1] rounded-lg text-[12.5px] text-[#1d3557] focus:outline-none focus:border-[#457b9d]/50 cursor-pointer";

export function FilterBarShell({
  pending,
  children,
}: {
  pending: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`bg-white rounded-2xl border border-[#1d3557]/[0.06] shadow-[0_2px_8px_-4px_rgba(29,53,87,0.06)] p-4 mb-5 transition-opacity ${
        pending ? "opacity-70" : ""
      }`}
    >
      <div className="flex flex-wrap items-center gap-2.5">{children}</div>
    </div>
  );
}

export function FilterSelect({
  value,
  onChange,
  children,
}: {
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={FILTER_SELECT_CLS}>
      {children}
    </select>
  );
}

/** Debounced free-text search bound to a URL param. */
export function FilterSearch({
  paramKey = "q",
  placeholder,
  pending,
  get,
  setParam,
}: {
  paramKey?: string;
  placeholder: string;
  pending: boolean;
  get: (k: string) => string;
  setParam: (k: string, v: string) => void;
}) {
  const current = get(paramKey);
  const [search, setSearch] = useState(current);
  const [lastCurrent, setLastCurrent] = useState(current);

  // Sync the field when the URL param changes externally (e.g. "Rensa"), using
  // React's "adjust state during render" pattern — not an effect, so no
  // cascading render.
  if (current !== lastCurrent) {
    setLastCurrent(current);
    setSearch(current);
  }

  // Debounce into the URL.
  useEffect(() => {
    if (search === current) return;
    const t = setTimeout(() => setParam(paramKey, search), 300);
    return () => clearTimeout(t);
  }, [search, current, setParam, paramKey]);

  return (
    <div className="relative flex-1 min-w-[200px]">
      {pending ? (
        <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#457b9d] animate-spin" strokeWidth={1.5} />
      ) : (
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#94A3B8]" strokeWidth={1.5} />
      )}
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-9 pr-3 py-2 bg-[#F9FAFB] border border-[#1d3557]/[0.08] rounded-lg text-[13px] text-[#1d3557] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#457b9d]/50"
      />
    </div>
  );
}

export function ClearFiltersButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12.5px] font-semibold text-[#64748B] hover:text-[#1d3557] hover:bg-[#F9FAFB] transition-colors cursor-pointer"
    >
      <X className="w-3.5 h-3.5" strokeWidth={2} />
      Rensa
    </button>
  );
}
