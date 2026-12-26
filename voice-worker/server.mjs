import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const fields = "id,live_session_id,deadline,last_activity_at,session_id";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bodyLimit = 1024;

/** Run one replica per database. Both startup recovery and /attach use this registry. */
export function createWorker({ db, apiKey, secret, createMonitor }) {
  if (!secret || secret.trim().length < 32) throw new Error("VOICE_WORKER_SECRET must contain at least 32 characters");
  if (!apiKey) throw new Error("Missing OPENAI_API_KEY");
  const expected = Buffer.from("Bearer " + secret);
  const active = new Map();
  let stopping = false;
  let recovering = false;
  let timer;

  function monitor(call) {
    if (stopping) return null;
    if (active.has(call.id)) return active.get(call.id);
    const handle = createMonitor({ call, db, apiKey });
    active.set(call.id, handle);
    const release = () => active.delete(call.id);
    handle.done.then(release, release);
    handle.ready.catch(() => console.warn("Voice monitor failed to attach"));
    return handle;
  }

  function openCalls() {
    return db.from("voice_calls").select(fields).eq("state", "open")
      .abortSignal(AbortSignal.timeout(3000));
  }

  // Recover calls after a restart or missed notification. Include overdue calls
  // so the monitor can close them. A failed scan retries on the next interval.
  async function recover() {
    if (stopping || recovering) return;
    recovering = true;
    try {
      let cursor;
      while (!stopping) {
        const query = openCalls().order("id").limit(100);
        if (cursor) query.gt("id", cursor);
        const { data, error } = await query;
        if (error || !data) throw new Error();
        for (const call of data) monitor(call);
        if (data.length < 100) break;
        cursor = data.at(-1).id;
      }
    } catch {
      console.warn("Could not recover open voice calls");
    } finally {
      recovering = false;
    }
  }

  async function attach(id) {
    const { data, error } = await openCalls().eq("id", id).maybeSingle();
    if (error || !data) return false;
    const handle = monitor(data);
    return handle && await handle.ready && handle.isReady() && !stopping && active.get(id) === handle;
  }

  async function request(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (stopping) return res.writeHead(503).end();
    if (req.method === "GET" && req.url === "/health") return res.writeHead(200).end();
    const readiness = req.method === "GET" && req.url === "/ready";
    if (!readiness && (req.method !== "POST" || req.url !== "/attach")) return res.writeHead(404).end();
    const supplied = Buffer.from(req.headers.authorization ?? "");
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return res.writeHead(401).end();
    }
    if (readiness) return res.writeHead(204).end();
    if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return res.writeHead(415).end();
    }
    const tooLarge = () => res.writeHead(413, { Connection: "close" }).end();
    if (Number(req.headers["content-length"]) > bodyLimit) return tooLarge();
    const parts = [];
    let size = 0;
    for await (const part of req.iterator({ destroyOnReturn: false })) {
      size += part.length;
      if (size > bodyLimit) return tooLarge();
      parts.push(part);
    }
    let id;
    try { id = JSON.parse(Buffer.concat(parts).toString())?.callId; }
    catch { return res.writeHead(400).end(); }
    if (typeof id !== "string" || !uuid.test(id)) return res.writeHead(400).end();
    // Nothing from the caller other than the lookup key reaches the monitor.
    const timeout = setTimeout(() => res.writeHead(503).end(), 8000);
    try {
      const ready = await attach(id.toLowerCase());
      if (!res.writableEnded) res.writeHead(ready ? 204 : 503).end();
    } finally {
      clearTimeout(timeout);
    }
  }

  const server = createServer({ headersTimeout: 5000, requestTimeout: 10000 }, (req, res) => {
    request(req, res).catch(() => {
      if (!res.writableEnded) res.writeHead(503).end();
    });
  });
  server.maxConnections = 256;
  server.on("listening", () => {
    void recover();
    timer = setInterval(recover, 10_000);
  });

  async function shutdown() {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    server.close();
    const handles = Array.from(active.values());
    for (const handle of handles) handle.close("shutdown");
    await Promise.allSettled(handles.map((handle) => handle.done));
  }
  return { server, shutdown };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { createMonitor } = await import("./monitor.mjs");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { server, shutdown } = createWorker({
    db, createMonitor, apiKey: process.env.OPENAI_API_KEY, secret: process.env.VOICE_WORKER_SECRET,
  });
  const stop = () => {
    setTimeout(() => process.exit(1), 12_000).unref();
    void shutdown();
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  server.listen(Number(process.env.PORT ?? process.env.VOICE_WORKER_PORT ?? 8787), process.env.VOICE_WORKER_HOST);
}
