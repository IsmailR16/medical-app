import WebSocket from "ws";
import { createRoleplayGuard } from "./roleplay.mjs";
import { liveUsage, updateCall } from "./usage.mjs";

const IDLE_MS = 90_000;

// One monitor per paid Live session. It survives the Next.js request and
// never depends on a browser heartbeat or a submitted transcript.
export function createMonitor({ call, db, apiKey, Socket = WebSocket }) {
  let markReady, markDone;
  const ready = new Promise((resolve) => { markReady = resolve; });
  const done = new Promise((resolve) => { markDone = resolve; });
  const deadline = Date.parse(call.deadline);
  let activity = Date.parse(call.last_activity_at);
  let usage = { active: 0, paused: 0 };
  let socket, retry, watchdog;
  let lastSave = Date.now();
  let saving = false;
  let reason = null;
  let finished = false;
  let connected = false;
  let failures = 0;
  let lastPong = Date.now();
  const guard = createRoleplayGuard();
  const recent = new Set();
  const url = "wss://api.openai.com/v1/live/sessions/" + encodeURIComponent(call.live_session_id) + "/attach";

  function finish(finalUsage) {
    if (finished) return;
    finished = true;
    markReady(false);
    clearTimeout(retry);
    clearTimeout(watchdog);
    clearTimeout(setup);
    clearInterval(health);
    clearTimeout(limit);
    clearTimeout(idle);
    socket?.terminate();
    void updateCall(db, call.id, finalUsage ? "final" : "gone", finalUsage, reason ?? "remote")
      .finally(markDone);
  }

  function requestClosure() {
    if (socket?.readyState !== Socket.OPEN) return;
    clearTimeout(watchdog);
    // Missing terminal event: reconnect and close again. Never infer a
    // successful hangup just because the monitoring socket went away.
    watchdog = setTimeout(() => socket?.terminate(), 4500);
    socket.send(JSON.stringify({ type: "session.close" }));
  }

  function close(why) {
    if (reason || finished) return;
    reason = why;
    markReady(false);
    requestClosure();
  }

  function expireIdle() {
    return setTimeout(() => close("idle"), Math.max(0, activity + IDLE_MS - Date.now()));
  }

  async function checkpoint() {
    if (finished || saving || reason) return;
    saving = true;
    lastSave = Date.now();
    const active = await updateCall(db, call.id, "progress", usage, null, new Date(activity).toISOString());
    saving = false;
    if (!active && !finished) close("inactive_session");
  }

  function receive(raw) {
    if (finished) return;
    let e;
    try { e = JSON.parse(raw.toString()); } catch { return; }
    if (!e?.type) return;
    if (e.type === "session.closed") return finish(liveUsage(e.usage));
    if (reason) return;
    if (e.type === "session.usage.updated") {
      const next = liveUsage(e.usage);
      if (next && next.active + next.paused >= usage.active + usage.paused) usage = next;
      return;
    }
    // Reflected audio is discarded. Keep only a short in-memory text window.
    if (e.type !== "session.input_transcript.delta" && e.type !== "session.output_transcript.delta") return;
    if (typeof e.delta !== "string" || !e.delta) return;
    if (e.event_id) {
      if (recent.has(e.event_id)) return;
      recent.add(e.event_id);
      if (recent.size > 256) recent.delete(recent.values().next().value);
    }
    const now = Date.now();
    if (e.type === "session.input_transcript.delta" && e.delta.trim()) {
      activity = now;
      clearTimeout(idle);
      idle = expireIdle();
    }
    const correction = guard(e, now);
    if (correction && socket?.readyState === Socket.OPEN) {
      socket.send(JSON.stringify({ type: "session.instructions.append", delegation_id: null, content: correction }));
    }
  }

  function connect() {
    if (finished) return;
    const ws = new Socket(url, {
      headers: { Authorization: "Bearer " + apiKey }, handshakeTimeout: 3500,
      maxPayload: 2 * 1024 * 1024,
    });
    socket = ws;
    ws.on("message", receive);
    ws.on("pong", () => { lastPong = Date.now(); });
    ws.once("open", () => {
      connected = true;
      failures = 0;
      lastPong = Date.now();
      clearTimeout(setup);
      if (reason) return requestClosure();
      if (Date.now() >= deadline || Date.now() >= activity + IDLE_MS || !call.session_id) return close("expired");
      markReady(true);
    });
    ws.once("unexpected-response", (_request, res) => {
      res.resume();
      if (res.statusCode === 404 || res.statusCode === 410) finish(null);
      else ws.terminate();
    });
    ws.on("error", () => { /* close schedules recovery */ });
    ws.once("close", () => {
      clearTimeout(watchdog);
      if (finished) return;
      failures++;
      if (connected && failures >= 3) close("lost_monitor");
      if (failures === 3) console.warn("Voice sideband unavailable, retrying closure");
      const maxDelay = Date.now() > deadline + 60_000 ? 60_000 : 3000;
      retry = setTimeout(connect, Math.min(maxDelay, 250 * 2 ** Math.min(failures - 1, 8)));
    });
  }

  const setup = setTimeout(() => close("attach_timeout"), 5000);
  const limit = setTimeout(() => close("deadline"), Math.max(0, deadline - Date.now()));
  let idle = expireIdle();
  const health = setInterval(() => {
    if (socket?.readyState === Socket.OPEN) {
      if (Date.now() - lastPong > 15_000) socket.terminate();
      else socket.ping();
    }
    if (Date.now() - lastSave >= 10_000) void checkpoint();
  }, 5000);
  connect();
  const isReady = () => !finished && !reason && socket?.readyState === Socket.OPEN && Date.now() < deadline;
  return { ready, done, close, isReady };
}
