import "server-only";
import { randomUUID } from "node:crypto";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { chatRates, type ChatModel, type ChatUsage, LIVE_MODEL, LIVE_RATES, PRICING_VERSION, sekPerUsd } from "./pricing";

export type CostContext = { sessionId: string };
type ChatOperation = "interview" | "grading_area" | "grading_meta";
type Completion = {
  id?: string;
  _request_id?: string | null;
  usage?: ChatUsage;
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
  context: CostContext, operation: ChatOperation, model: ChatModel,
  result: Completion | null, failedRequestId?: string | null,
) {
  const usage = result?.usage;
  const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0;
  const written = usage?.prompt_tokens_details?.cache_write_tokens ?? 0;
  const requestId = result?._request_id ?? failedRequestId ?? null;
  const measured = usage && count(usage.prompt_tokens) && count(usage.completion_tokens) &&
    count(cached) && count(written) && cached + written <= usage.prompt_tokens;
  await insert(context.sessionId, operation, {
    event_key: "chat:" + (result?.id || requestId || randomUUID()),
    provider_request_id: requestId,
    model, ...chatRates(model, measured ? usage : undefined),
    ...(measured ? {
      status: "measured", input_tokens: usage.prompt_tokens, cached_tokens: cached,
      output_tokens: usage.completion_tokens,
    } : { status: "missing" }),
  });
}

// Successful allocations are logged atomically by bind_voice_call.
export function recordVoiceFailure(sessionId: string, requestId: string | null) {
  return insert(sessionId, "voice", {
    event_key: "failed:" + (requestId || randomUUID()),
    provider_request_id: requestId, model: LIVE_MODEL, ...LIVE_RATES, status: "missing",
  });
}
