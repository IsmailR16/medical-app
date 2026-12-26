import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createWorker } from "../voice-worker/server.mjs";

const secret = "local-worker-test-secret".repeat(2);
const authorization = "Bearer " + secret;
const call = {
  id: "cdd2d82c-1111-4111-8111-333333333333", live_session_id: "live-from-db",
  deadline: "2020-01-01T00:00:00Z", last_activity_at: null, session_id: null,
};

// Only loopback HTTP. PostgREST is stubbed at the SDK transport boundary.
async function fixture(t, { recover = [], ready = Promise.resolve(true) } = {}) {
  const starts = [];
  const closed = [];
  const queries = [];
  const db = createClient("https://offline.example.test", "offline-service", {
    global: {
      fetch: async (url) => {
        const query = new URL(url).searchParams;
        queries.push(query);
        if (query.get("state") !== "eq.open") return new Response(null, { status: 400 });
        if (!query.has("id")) return Response.json(recover);
        return Response.json(query.get("id") === "eq." + call.id ? [call] : []);
      },
    },
  });
  const { server, shutdown } = createWorker({
    db, secret, apiKey: "test-key",
    createMonitor({ call, apiKey }) {
      starts.push({ call, apiKey });
      const { promise: done, resolve } = Promise.withResolvers();
      return { ready, done, isReady: () => true, close(reason) { closed.push(reason); resolve(); } };
    },
  });
  t.after(shutdown);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  const attach = (body, auth = authorization) => fetch(url + "/attach", {
    method: "POST", headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { starts, closed, queries, attach, url, shutdown };
}

test("public health check reveals no configuration and readiness requires authentication", async (t) => {
  assert.throws(() => createWorker({ secret: "short" }), /VOICE_WORKER_SECRET/);
  const { url } = await fixture(t);
  const health = await fetch(url + "/health");
  assert.equal(health.status, 200);
  assert.equal(await health.text(), "");
  assert.equal((await fetch(url + "/ready")).status, 401);
  const ready = await fetch(url + "/ready", { headers: { authorization } });
  assert.equal(ready.status, 204);
  assert.equal(ready.headers.get("cache-control"), "no-store");
});

test("reject malformed or unauthorized requests before looking up a call", async (t) => {
  const { attach, queries, starts } = await fixture(t);
  assert.equal((await attach({ callId: call.id }, "Bearer " + "x".repeat(secret.length))).status, 401);
  assert.equal((await attach({ callId: "bad" })).status, 400);
  assert.equal((await attach({ callId: "a".repeat(1024) })).status, 413);
  assert.equal(queries.length, 1); // Startup scan only.
  assert.equal((await attach({ callId: "11111111-2222-4333-8444-555555555555" })).status, 503);
  assert.equal(starts.length, 0);
});

test("concurrent attach requests share the database-backed monitor and drain once", async (t) => {
  const { attach, starts, shutdown, closed } = await fixture(t);
  const requests = await Promise.all([
    attach({ callId: call.id, live_session_id: "forged", deadline: "2099-12-31" }),
    attach({ callId: call.id.toUpperCase() }),
  ]);
  assert.deepEqual(requests.map((r) => r.status), [204, 204]);
  assert.deepEqual(starts, [{ call, apiKey: "test-key" }]);
  await shutdown();
  assert.deepEqual(closed, ["shutdown"]);
});

test("startup recovers overdue calls and unavailable monitors never acknowledge attach", async (t) => {
  const { attach, starts, url } = await fixture(t, { recover: [call], ready: Promise.resolve(false) });
  await fetch(url + "/health");
  assert.equal(starts.length, 1);
  assert.equal((await attach({ callId: call.id })).status, 503);
  assert.equal(starts.length, 1);
});
