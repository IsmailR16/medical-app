import "server-only";
import { randomUUID } from "node:crypto";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { CHAT_RATES, LIVE_MODEL, LIVE_RATES, PRICING_VERSION, sekPerUsd } from "./pricing";

export type CostContext = { sessionId: string };
type ChatOperation = "interview" | "grading_area" | "grading_meta";
type Completion = {
  id?: string;
  _request_id?: string | null;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    prompt_tokens_details?: { cached_tokens?: number };
  };
};
type Db = ReturnType<typeof createServiceRoleClient>;

// A transient database failure may retry the same idempotent write, never
// the paid model request. Do not log the request body or a raw DB error.
async function write(operation: string, run: (db: Db) => PromiseLike<{ error: { code: string } | null }>) {
  let code = "connection";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error } = await run(createServiceRoleClient());
      if (!error) return;
      code = error.code || "connection";
      if (code.startsWith("42") || code.startsWith("23") || code.startsWith("PGRST2")) break;
    } catch { /* Retry once with the same event key. */ }
  }
  console.error("AI usage write failed", { operation, code });
}

function insert(sessionId: string, operation: ChatOperation | "voice", fields: Record<string, unknown>) {
  const row = {
    session_id: sessionId, operation, pricing_version: PRICING_VERSION, sek_per_usd: sekPerUsd(),
    ...fields,
  };
  return write(operation, (db) => db.from("ai_usage_logs")
    .upsert(row, { onConflict: "event_key", ignoreDuplicates: true })
    .abortSignal(AbortSignal.timeout(2500)));
}

function count(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 2147483647;
}

export async function recordChatUsage(
  context: CostContext, operation: ChatOperation, model: keyof typeof CHAT_RATES,
  result: Completion | null, failedRequestId?: string | null,
) {
  const usage = result?.usage;
  const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0;
  const requestId = result?._request_id ?? failedRequestId ?? null;
  const measured = usage && count(usage.prompt_tokens) && count(usage.completion_tokens) &&
    count(cached) && cached <= usage.prompt_tokens;
  await insert(context.sessionId, operation, {
    event_key: "chat:" + (result?.id || requestId || randomUUID()),
    provider_request_id: requestId,
    model, ...CHAT_RATES[model],
    ...(measured ? {
      status: "measured", input_tokens: usage.prompt_tokens, cached_tokens: cached,
      output_tokens: usage.completion_tokens,
    } : { status: "missing" }),
  });
}

// A successful allocation incurs the WebRTC minimum even without a transcript.
// Failures without an allocation have unknown cost, not a measured zero.
export function recordVoiceStart(sessionId: string, liveId: string | null, requestId: string | null) {
  return insert(sessionId, "voice", {
    event_key: liveId ? "live:" + liveId : "failed:" + (requestId || randomUUID()),
    provider_request_id: requestId, model: LIVE_MODEL, ...LIVE_RATES,
    status: liveId ? "provisional" : "missing",
  });
}

type Call = { sessionId: string; liveSessionId: string; startedAt: number };

// The browser relays cumulative seconds to limit lost usage on abrupt disconnects.
// It can only advance an existing provisional row. Only the provider can finalize.
export async function recordVoiceProgress(call: Call, seconds: unknown) {
  const elapsed = Math.ceil((Date.now() - call.startedAt) / 1000);
  if (!count(seconds) || seconds > elapsed + 15 || seconds > 630 || elapsed > 660) return false;
  await write("voice_progress", (db) => db.from("ai_usage_logs")
    .update({ active_seconds: seconds })
    .eq("event_key", "live:" + call.liveSessionId).eq("session_id", call.sessionId)
    .eq("status", "provisional").lt("active_seconds", seconds)
    .abortSignal(AbortSignal.timeout(2500)));
  return true;
}

/** Only call with the session.closed event from the authenticated sideband. */
export async function recordVoiceFinal(call: Call, usage: unknown) {
  if (typeof usage !== "object" || !usage) return;
  const { seconds, active_seconds, paused_seconds } = usage as Record<string, unknown>;
  if (!count(seconds)) return;
  // GPT-Live can provide only seconds. This application defaults to active audio.
  const paused = paused_seconds ?? (count(active_seconds) ? seconds - active_seconds : 0);
  if (!count(paused)) return;
  const active = active_seconds ?? seconds - paused;
  if (!count(active) || active + paused !== seconds) return;
  await write("voice_final", (db) => db.from("ai_usage_logs")
    .update({ active_seconds: active, standby_seconds: paused, status: "measured" })
    .eq("event_key", "live:" + call.liveSessionId).eq("session_id", call.sessionId)
    .eq("status", "provisional").abortSignal(AbortSignal.timeout(2500)));
}
