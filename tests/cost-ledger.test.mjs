import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";

// Use the real Supabase query builder with an offline PostgREST transport.
const fixtures = {
  "server-only": "export {};",
  "next/server": "export const NextResponse = Response;",
  "next/navigation": 'export function redirect(url) { throw new Error("redirect " + url); }',
  "@clerk/nextjs/server": 'export async function auth() { return { userId: "student" }; }',
  ws: `
    import { EventEmitter } from "node:events";
    export default class FakeSideband extends EventEmitter {
      constructor() { super(); queueMicrotask(() => this.emit("open")); }
      send(data) {
        if (JSON.parse(data).type !== "session.close") throw new Error("Expected session.close");
        this.emit("message", JSON.stringify({ type: "session.usage.updated", usage: { seconds: 30 } }));
        this.emit("message", JSON.stringify({ type: "session.closed", usage: {
          seconds: 90, active_seconds: 60, paused_seconds: 30
        } }));
      }
      close() { this.emit("close"); }
    }`,
};
registerHooks({
  resolve(id, context, next) {
    if (Object.hasOwn(fixtures, id)) {
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(fixtures[id]) };
    }
    if (id.startsWith("@/")) return next(new URL("../" + id.slice(2) + ".ts", import.meta.url).href, context);
    if (id === "./pricing") return next(id + ".ts", context);
    return next(id, context);
  },
});

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://offline.example.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service";
process.env.OPENAI_API_KEY = "test-openai";
const writes = [];
let failOnce;
globalThis.fetch = async (url, init) => {
  writes.push({ url: new URL(url), body: JSON.parse(init.body), headers: new Headers(init.headers), method: init.method });
  if (failOnce) {
    failOnce = false;
    return Response.json({ code: "503" }, { status: 503 });
  }
  return new Response(null, { status: 204 });
};
const { recordChatUsage, recordVoiceStart, recordVoiceFinal } = await import("@/lib/costs/ledger");
const { signVoiceToken } = await import("@/lib/voice/token");
const { getAdminCosts } = await import("@/lib/db/costs");
const { POST: progress } = await import("../app/api/sessions/[id]/voice/usage/route.ts");
const { POST: end } = await import("../app/api/sessions/[id]/voice/end/route.ts");
const call = { userId: "student", sessionId: "session", liveSessionId: "live", startedAt: Date.now() - 90_000 };
const voiceToken = signVoiceToken(call);
const post = (handler, body, id = call.sessionId) => handler(
  new Request("https://offline.example.test", { method: "POST", body: JSON.stringify(body) }),
  { params: Promise.resolve({ id }) },
);

beforeEach(() => {
  writes.length = 0;
  failOnce = false;
  delete process.env.AI_COST_SEK_PER_USD;
});

test("token counts, rates and request IDs are saved without model content or student identity", async () => {
  process.env.AI_COST_SEK_PER_USD = "9.51";
  await recordChatUsage(call, "interview", "gpt-4.1-mini", {
    id: "completion", _request_id: "req1", choices: [{ content: "private" }],
    usage: { prompt_tokens: 1000, completion_tokens: 100, prompt_tokens_details: { cached_tokens: 400 } },
  });
  assert.equal(writes.length, 1);
  const { url, body, headers } = writes[0];
  assert.equal(url.pathname, "/rest/v1/ai_usage_logs");
  assert.equal(url.searchParams.get("on_conflict"), "event_key");
  assert.match(headers.get("prefer"), /resolution=ignore-duplicates/);
  assert.deepEqual(body, {
    session_id: "session", operation: "interview", model: "gpt-4.1-mini", status: "measured",
    pricing_version: "2026-12-24", sek_per_usd: 9.51, event_key: "chat:completion",
    provider_request_id: "req1", input_per_million: 0.4, cached_per_million: 0.1,
    output_per_million: 1.6, input_tokens: 1000, cached_tokens: 400, output_tokens: 100,
  });
});

test("a transient DB error retries the identical event, failed requests carry no invented usage", async () => {
  failOnce = true;
  await recordChatUsage(call, "grading_meta", "gpt-5.4-mini", null, "failed");
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0].body, writes[1].body);
  assert.equal(writes[0].body.status, "missing");
  assert.equal(writes[0].body.input_tokens, undefined);
  assert.equal(writes[0].body.sek_per_usd, 10);
  assert.equal(writes[0].body.cached_per_million, 0.075);
});

test("an allocation without a saved transcript includes startup pricing", async () => {
  await recordVoiceStart(call.sessionId, call.liveSessionId, "req");
  await recordVoiceStart(call.sessionId, null, null);
  assert.equal(writes[0].body.event_key, "live:live");
  assert.equal(writes[0].body.status, "provisional");
  assert.equal(writes[0].body.active_per_minute, 0.05);
  assert.equal(writes[0].body.standby_per_minute, 0.02);
  assert.equal(writes[0].body.minimum_seconds, 15);
  assert.equal(writes[1].body.status, "missing");
});

test("clients can only advance their own provisional call within elapsed time", async () => {
  assert.equal((await post(progress, { voiceToken, seconds: 34 }, "other")).status, 403);
  assert.equal((await post(progress, { voiceToken, seconds: 500 })).status, 400);
  assert.equal((await post(progress, { voiceToken, seconds: -1 })).status, 400);
  assert.equal((await post(progress, { voiceToken, seconds: 40, status: "measured", cost_usd: 222 })).status, 204);
  assert.equal(writes.length, 1);
  const { url, body, method } = writes[0];
  assert.equal(method, "PATCH");
  assert.deepEqual(body, { active_seconds: 40 });
  assert.equal(url.searchParams.get("active_seconds"), "lt.40");
  assert.equal(url.searchParams.get("status"), "eq.provisional");
  assert.equal(url.searchParams.get("event_key"), "eq.live:live");
  assert.equal(url.searchParams.get("session_id"), "eq.session");
});

test("only the sideband finalizes Live usage and totals replace previous checkpoints", async () => {
  assert.equal((await post(end, { voiceToken: voiceToken + "!" })).status, 403);
  assert.equal((await post(end, { voiceToken, usage: { seconds: 1 } })).status, 204);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].body, { status: "measured", active_seconds: 60, standby_seconds: 30 });
  assert.equal(writes[0].url.searchParams.get("status"), "eq.provisional");
  await recordVoiceFinal(call, { seconds: 12, active_seconds: 20, paused_seconds: 2 });
  assert.equal(writes.length, 1);
  await recordVoiceFinal(call, { seconds: 100 });
  assert.deepEqual(writes[1].body, { status: "measured", active_seconds: 100, standby_seconds: 0 });
});

test("a non-admin cannot run service-role reports", async () => {
  process.env.ADMIN_USER_IDS = "admin";
  await assert.rejects(getAdminCosts({ period: "month", group: "user", page: 1, search: "" }), /redirect/);
  assert.equal(writes.length, 0);
});
