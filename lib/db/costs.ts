import "server-only";
import { redirect } from "next/navigation";
import { getAdminUserId } from "@/lib/auth/admin";
import { createServiceRoleClient } from "@/lib/supabase/server";

export type CostGroup = "session" | "case" | "user";
export type CostPeriod = "today" | "7d" | "30d" | "month" | "all";
type UsageTotals = {
  requests: number;
  provisional: number;
  missing: number;
  cost_usd: number;
  cost_sek: number;
};
export type CostTotals = UsageTotals & {
  interview_sek: number;
  grading_sek: number;
  voice_sek: number;
  sessions: number;
  voice_seconds: number;
};
export type CostRow = CostTotals & {
  id: string | null;
  case_title: string | null;
  user_email: string | null;
  last_at: string;
};
export type SessionCost = UsageTotals & {
  operation: "interview" | "grading_area" | "grading_meta" | "voice";
  model: string;
  input_tokens: number;
  cached_tokens: number;
  output_tokens: number;
  active_seconds: number;
  standby_seconds: number;
  sek_per_usd: number;
  pricing_version: string;
};

function periodStart(period: CostPeriod) {
  if (period === "all") return null;
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  if (period === "month") date.setUTCDate(1);
  if (period === "7d" || period === "30d") date.setUTCDate(date.getUTCDate() - (period === "7d" ? 6 : 29));
  return date.toISOString();
}

async function report<T>(name: string, args: Record<string, unknown>): Promise<T | null> {
  if (!(await getAdminUserId())) redirect("/dashboard");
  const { data, error } = await createServiceRoleClient().rpc(name, args);
  if (error) {
    console.error("AI cost report unavailable", { name, code: error.code });
    return null;
  }
  return data as T;
}

export async function getAdminCosts(options: {
  group: CostGroup; period: CostPeriod; search: string; page: number;
}) {
  const pageSize = 25;
  const result = await report<{ totals: CostTotals; rows: CostRow[]; count: number }>("admin_ai_costs", {
    p_group: options.group,
    p_from: periodStart(options.period),
    p_search: options.search.trim().slice(0, 100),
    p_limit: pageSize,
    p_offset: (Math.min(1_000_000, Math.max(1, options.page)) - 1) * pageSize,
  });
  return result ? { ...result, pageSize } : null;
}

export function getSessionCosts(sessionId: string) {
  return report<SessionCost[]>("admin_ai_session_costs", { p_session_id: sessionId });
}
