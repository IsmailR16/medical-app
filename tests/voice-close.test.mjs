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
function fixture(t, { failEnd = false, allocation } = {}) {
  const requests = [];
  const closing = [];
  const track = { stopped: false, stop() { this.stopped = true; } };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const audio = { currentTime: 2, played: { length: 0 }, pause() { this.paused = true; } };
  const emit = (type, fields = {}) => channel.onmessage({ data: JSON.stringify({ type, ...fields }) });
  const confirm = () => emit("session.closed", { usage: { seconds: 67 } });
  const channel = {
    readyState: "connecting",
    send(data) {
      closing.push(JSON.parse(data).type);
      queueMicrotask(confirm);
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
    setTimeout: (...args) => setTimeout(...args).unref(),
    clearTimeout,
    async fetch(path, options) {
      requests.push({ path, method: options.method, body: JSON.parse(options.body), keepalive: options.keepalive });
      if (path === url) {
        allocated.resolve();
        await allocation;
        return Response.json({ sdp: "v=0", voiceToken });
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
  const call = new BrowserVoiceCall(url, () => {}, () => {}, () => {});
  function assertReleased() {
    assert.equal(track.stopped, true);
    assert.equal(audio.paused, true);
    assert.equal(channel.readyState, "closed");
    assert.equal(peer.closed, true);
    assert.deepEqual(requests.filter(({ path }) => path === url + "/end"), [
      { path: url + "/end", method: "POST", body: { voiceToken }, keepalive: true },
    ]);
  }
  return { call, emit, closing, requests, assertReleased, allocating: allocated.promise };
}

test("repeated stop and page exit use one server close and release the microphone", async (t) => {
  const { call, closing, assertReleased } = fixture(t);
  await call.start();
  const first = call.close();
  call.abandon();
  await Promise.all([first, call.close()]);
  assert.deepEqual(closing, ["server"]);
  assertReleased();
});

test("a failed server close falls back to WebRTC and preserves heard turns for review", async (t) => {
  const { call, emit, closing, assertReleased } = fixture(t, { failEnd: true });
  await call.start();
  emit("session.input_transcript.delta", { delta: "Var?", start_ms: 0, end_ms: 500 });
  emit("session.output_transcript.delta", { delta: "I armen.", start_ms: 900, end_ms: 1600 });
  emit("session.output_transcript.delta", { delta: "Mer...", start_ms: 1800, end_ms: 2800 });
  await call.close();
  assert.deepEqual(closing, ["server", "session.close"]);
  assert.deepEqual(call.turns(true).map(({ content }) => content), ["Var?", "I armen."]);
  assertReleased();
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
  assertReleased();
});

test("Live checkpoints are throttled cumulative seconds, including the final close event", async (t) => {
  const { call, emit, requests, closing } = fixture(t);
  await call.start();
  for (const seconds of ["90", -5, 65.5, 31, 32, 33, 63, 31]) {
    emit("session.usage.updated", { usage: { seconds } });
  }
  emit("session.closed", { usage: { seconds: 67 } });
  await call.close();
  assert.deepEqual(closing, [], "the provider already closed this call");
  const checkpoints = requests.filter(({ path }) => path === url + "/usage");
  assert.deepEqual(checkpoints.map(({ body }) => body), [
    { voiceToken, seconds: 31 }, { voiceToken, seconds: 63 }, { voiceToken, seconds: 67 },
  ]);
  assert.ok(checkpoints.every(({ method, keepalive }) => method === "POST" && keepalive));
});
