import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(id, context, next) {
    if (id.startsWith("./") && context.parentURL?.endsWith(".ts")) return next(id + ".ts", context);
    return next(id, context);
  },
});
const { BrowserVoiceCall } = await import("../lib/voice/browser-call.ts");
const url = "/api/sessions/test/voice";
const voiceToken = "signed-call-token";

// Drive the public call lifecycle through WebRTC events, without a microphone,
// network, OpenAI key or any real-time delays.
function fixture(t, { failEnd = false, noConfirmation = false, allocation, maxSeconds = 600 } = {}) {
  const requests = [];
  const closing = [];
  const notices = [];
  let now = Date.UTC(2026, 11, 25);
  t.mock.method(Date, "now", () => now);
  const timers = new Map();
  function advance(ms) {
    now += ms;
    for (const [id, timer] of timers) {
      if (timer.at > now) continue;
      timers.delete(id);
      timer.run();
    }
  }
  const track = { stopped: false, stop() { this.stopped = true; } };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const audio = { currentTime: 2, played: { length: 0 }, pause() { this.paused = true; } };
  const emit = (type, fields = {}) => channel.onmessage({ data: JSON.stringify({ type, ...fields }) });
  const confirm = () => emit("session.closed", { usage: { seconds: 67 } });
  const channel = {
    readyState: "connecting",
    send(data) {
      closing.push(JSON.parse(data).type);
      if (!noConfirmation) queueMicrotask(confirm);
    },
    close() { this.readyState = "closed"; this.onclose(); },
  };
  class Peer extends EventTarget {
    iceGatheringState = "complete";
    addTrack() {}
    createDataChannel() { return channel; }
    createOffer() { return { sdp: "v=0" }; }
    setLocalDescription(offer) { this.localDescription = offer; }
    setRemoteDescription() { channel.readyState = "open"; emit("session.started"); }
    close() { this.closed = true; }
  }
  const peer = new Peer();
  const allocated = Promise.withResolvers();
  const browser = {
    isSecureContext: true,
    RTCPeerConnection: class { constructor() { return peer; } },
    Audio: class { constructor() { return audio; } },
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    setTimeout: (run, ms) => {
      const id = Symbol();
      timers.set(id, { at: now + ms, run });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    async fetch(path, options) {
      requests.push({ path, method: options.method, body: JSON.parse(options.body), keepalive: options.keepalive });
      if (path === url) {
        allocated.resolve();
        await allocation;
        return Response.json({
          sdp: "v=0", voiceToken, maxSeconds, remainingSeconds: 1000, idleSeconds: 90,
          deadline: now + maxSeconds * 1000,
        });
      }
      if (path === url + "/end") {
        closing.push("server");
        if (failEnd) throw new TypeError("Offline");
        if (channel.readyState === "open") queueMicrotask(confirm);
      }
      return new Response(null, { status: 204 });
    },
  };
  for (const key of ["window", "navigator", "RTCPeerConnection", "Audio", "fetch"]) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value: key === "window" ? browser : browser[key] });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  const call = new BrowserVoiceCall(url, () => {}, () => {}, (notice) => notices.push(notice));
  function assertReleased(server = false) {
    assert.equal(track.stopped, true);
    assert.equal(audio.paused, true);
    assert.equal(channel.readyState, "closed");
    assert.equal(peer.closed, true);
    assert.deepEqual(requests.filter(({ path }) => path === url + "/end"), server ? [
      { path: url + "/end", method: "POST", body: { voiceToken }, keepalive: true },
    ] : []);
  }
  return { call, emit, closing, requests, assertReleased, notices, advance, allocating: allocated.promise };
}

test("page exit during stop sends a single keepalive request", async (t) => {
  const { call, closing, assertReleased } = fixture(t);
  await call.start();
  const first = call.close();
  call.abandon();
  call.abandon();
  await Promise.all([first, call.close()]);
  assert.deepEqual(closing, ["session.close", "server"]);
  assertReleased(true);
});

test("a confirmed WebRTC close preserves heard turns without calling the fallback", async (t) => {
  const { call, emit, closing, assertReleased } = fixture(t);
  await call.start();
  emit("session.input_transcript.delta", { delta: "Var?", start_ms: 0, end_ms: 500 });
  emit("session.output_transcript.delta", { delta: "I armen.", start_ms: 900, end_ms: 1600 });
  emit("session.output_transcript.delta", { delta: "Mer...", start_ms: 1800, end_ms: 2800 });
  await Promise.all([call.close(), call.close()]);
  assert.deepEqual(closing, ["session.close"]);
  assert.deepEqual(call.turns(true).map(({ content }) => content), ["Var?", "I armen."]);
  assertReleased();
});

test("unconfirmed WebRTC shutdown waits for the grace period then uses the server once", async (t) => {
  const { call, closing, advance, assertReleased } = fixture(t, { noConfirmation: true });
  await call.start();
  const closingCall = call.close();
  advance(2199);
  assert.deepEqual(closing, ["session.close"]);
  advance(1);
  await closingCall;
  assert.deepEqual(closing, ["session.close", "server"]);
  assertReleased(true);
});

test("the microphone is released even when both close paths fail", async (t) => {
  const { call, advance, assertReleased } = fixture(t, { noConfirmation: true, failEnd: true });
  await call.start();
  const closingCall = call.close();
  advance(2200);
  await assert.rejects(closingCall, /Offline/);
  assertReleased(true);
});

test("cancelling an in-flight allocation still closes the newly issued Live session", async (t) => {
  const allocation = Promise.withResolvers();
  const { call, closing, allocating, assertReleased } = fixture(t, { allocation: allocation.promise });
  const starting = call.start();
  await allocating;
  const stopping = call.close();
  allocation.resolve();
  await Promise.all([starting, stopping]);
  assert.deepEqual(closing, ["server"]);
  assertReleased(true);
});

test("the browser never relays usage and honors a provider shutdown", async (t) => {
  const { call, emit, requests, closing, notices } = fixture(t);
  await call.start();
  for (const seconds of ["90", -5, 65.5, 31, 32, 33, 63, 31]) {
    emit("session.usage.updated", { usage: { seconds } });
  }
  emit("session.closed", { usage: { seconds: 67 } });
  await call.close();
  assert.deepEqual(closing, [], "the provider already closed this call");
  assert.deepEqual(requests.map(({ path }) => path), [url]);
  assert.match(notices[0], /avslutats/);
});

test("the local safety timer ends at the server grant and cannot be extended by a second started event", async (t) => {
  const { call, emit, notices, advance } = fixture(t, { maxSeconds: 37 });
  await call.start();
  assert.equal(call.timing.remainingSeconds, 1000);
  assert.equal(call.timing.deadline - Date.now(), 37_000);
  advance(20_000);
  emit("session.started");
  advance(16_999);
  assert.deepEqual(notices, []);
  advance(1);
  assert.match(notices[0], /Samtalstiden/);
  await call.close();
});

test("the idle deadline only resets on student speech", async (t) => {
  const { call, emit, advance, notices } = fixture(t);
  await call.start();
  const delta = { delta: "Hej", start_ms: 0, end_ms: 200 };
  advance(60_000);
  emit("session.output_transcript.delta", delta);
  assert.equal(call.timing.idleDeadline - Date.now(), 30_000);
  emit("session.input_transcript.delta", delta);
  assert.equal(call.timing.idleDeadline - Date.now(), 90_000);
  advance(90_000);
  emit("session.closed");
  assert.match(notices[0], /inte hörde dig/);
  await call.close();
});
