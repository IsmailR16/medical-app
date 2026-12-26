import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";

const stubs = {
  "server-only": "export {};",
  "next/server": "export const NextResponse = Response;",
  "@clerk/nextjs/server": 'export async function auth() { return { userId: "student" }; }',
  "@/lib/voice/close": `export async function closeLiveSession(id) {
    globalThis.calls.push("close:" + id); return {closed:true,usage:{seconds:15}};
  }`,
};
registerHooks({
  resolve(id, context, next) {
    if (Object.hasOwn(stubs, id)) {
      return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(stubs[id]) };
    }
    if (id.startsWith("@/")) return next(new URL("../" + id.slice(2) + (id.endsWith(".mjs") ? "" : ".ts"), import.meta.url).href, context);
    if (id.startsWith("./") && context.parentURL?.endsWith(".ts")) return next(id + ".ts", context);
    return next(id, context);
  },
});
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "https://db.example.test", SUPABASE_SERVICE_ROLE_KEY: "offline",
  OPENAI_API_KEY: "offline", VOICE_PILOT_USER_IDS: "student",
  VOICE_WORKER_URL: "https://worker.example.test", VOICE_WORKER_SECRET: "x".repeat(32),
});
const { POST } = await import("../app/api/sessions/[id]/voice/route.ts");
const { verifyVoiceToken } = await import("@/lib/voice/token");
let ready, attached, grant, options, provider;
const calls = globalThis.calls = [];
beforeEach(() => {
  calls.length = 0;
  ready = attached = true;
  provider = true;
  grant = { id: "call", maxSeconds: 30, remainingSeconds: 60 };
});

globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  const route = url.pathname.split("/").pop();
  const body = init.body && JSON.parse(init.body);
  calls.push(route);
  if (url.hostname === "worker.example.test") {
    assert.equal(init.headers.Authorization, "Bearer " + process.env.VOICE_WORKER_SECRET);
    if (route === "attach") assert.deepEqual(body, { callId: "call" });
    return new Response(null, { status: (route === "ready" ? ready : attached) ? 204 : 503 });
  }
  if (url.hostname === "api.openai.com") {
    options = body.session;
    if (!provider) return new Response(null, { status: 429 });
    return Response.json({ session: { id: "provider" }, transport: { sdp: "private-answer" } });
  }
  switch (route) {
    case "sessions": return Response.json([{ status: "active", case_id: "case" }]);
    case "cases": return Response.json({ simulation: {
      patient: { name: "Anna", gender: "female", age: 59 }, opening_message: "Hej!",
    } });
    case "messages": return Response.json([]);
    case "reserve_voice_call": return Response.json(grant);
    case "bind_voice_call": return Response.json(new Date(Date.now() + 30_000).toISOString());
    case "ai_usage_logs": return new Response(null, { status: 204 });
    case "update_voice_call": calls.push(body.p_kind); return Response.json(false);
    default: throw new Error("Unmocked transport");
  }
};

const start = () => POST(new Request("https://offline.example.test", {
  method: "POST", body: JSON.stringify({ sdp: "v=0", maxSeconds: 9999 }),
}), { params: Promise.resolve({ id: "session" }) });

test("no paid request when worker or quota is unavailable", async () => {
  ready = false;
  assert.equal((await start()).status, 503);
  assert.equal(calls.includes("reserve_voice_call"), false);
  ready = true;
  for (const error of ["busy","daily","monthly","budget"]) {
    grant = { error };
    assert.equal((await start()).status, error === "busy" ? 409 : 429);
  }
  assert.equal(calls.includes("bind_voice_call"), false);
  assert.equal(calls.includes("attach"), false);
  assert.equal(options, undefined);
});

test("only release the answer after worker attachment, limiting browser commands", async () => {
  const response = await start();
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.maxSeconds, 30);
  assert.equal(result.sdp, "private-answer");
  assert.deepEqual(options.client.data_channel.allowed_client_events, ["session.close"]);
  assert.equal(verifyVoiceToken(result.voiceToken, "student", "session").callId, "call");
  assert.deepEqual(calls.slice(-4), ["reserve_voice_call","sessions","bind_voice_call","attach"]);
});

test("failed monitoring closes the paid session and withholds SDP", async () => {
  attached = false;
  const response = await start();
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private-answer/);
  assert.ok(calls.includes("close:provider") && calls.includes("final"));
});

test("rejected provider request releases reserved time", async () => {
  provider = false;
  assert.equal((await start()).status, 502);
  assert.ok(calls.includes("failed") && !calls.includes("attach"));
});
