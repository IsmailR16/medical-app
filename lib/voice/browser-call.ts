import { groupVoiceTurns, type VoiceFragment } from "./transcript";

export interface VoiceTiming {
  deadline: number;
  idleDeadline: number;
  remainingSeconds?: number;
}

function waitForIce(pc: RTCPeerConnection, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    function finish() {
      window.clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", changed);
      signal.removeEventListener("abort", finish);
      if (signal.aborted) reject(new DOMException("Aborted", "AbortError"));
      else resolve(); // An offer can already contain usable candidates at timeout.
    }
    function changed() { if (pc.iceGatheringState === "complete") finish(); }
    const timer = window.setTimeout(finish, 4000);
    pc.addEventListener("icegatheringstatechange", changed);
    signal.addEventListener("abort", finish, { once: true });
    if (signal.aborted || pc.iceGatheringState === "complete") finish();
  });
}

// One instance owns one microphone, peer connection and billable Live call.
export class BrowserVoiceCall {
  token = "";
  timing?: VoiceTiming;
  private readonly abort = new AbortController();
  private readonly audio = new Audio();
  private readonly fragments: VoiceFragment[] = [];
  private readonly seen = new Set<string>();
  private media?: MediaStream;
  private peer?: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private timer?: number;
  private playbackLimit?: number;
  private closeTask?: Promise<void>;
  private serverCloseTask?: Promise<void>;
  private confirmed = false;
  private idleMs = 90_000;
  private readonly closed: Promise<void>;
  private confirmClose!: () => void;

  constructor(
    private readonly url: string,
    private readonly onCaptions: () => void,
    private readonly onReady: () => void,
    private readonly onEnd: (error?: string) => void,
  ) {
    this.closed = new Promise((resolve) => { this.confirmClose = resolve; });
  }

  turns(final = false) {
    return groupVoiceTurns(this.fragments, final ? (this.playbackLimit ?? this.playedMs()) : Infinity);
  }

  private playedMs() {
    // Both timestamps are session-relative. Suppress pending/inaudible output
    // when stopping; the review also lets the student omit any misheard turn.
    if (this.audio.paused && !this.audio.played.length) return 0;
    return (this.audio.played.length ? this.audio.played.end(this.audio.played.length - 1) : this.audio.currentTime) * 1000;
  }

  setMuted(muted: boolean) {
    this.media?.getAudioTracks().forEach((track) => { track.enabled = !muted; });
  }

  async start() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      throw new Error("Röst kräver en webbläsare med mikrofonstöd och HTTPS eller localhost.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true }, video: false });
    if (this.abort.signal.aborted) { stream.getTracks().forEach((t) => t.stop()); return; }
    this.media = stream;
    const pc = new RTCPeerConnection();
    this.peer = pc;
    stream.getAudioTracks().forEach((track) => pc.addTrack(track, stream));
    pc.ontrack = (event) => {
      this.audio.srcObject = event.streams[0] ?? new MediaStream([event.track]);
      void this.audio.play().catch(() => {
        if (!this.abort.signal.aborted) this.onEnd("Ljudet kunde inte spelas upp. Tillåt ljud i webbläsaren och försök igen.");
      });
    };
    pc.onconnectionstatechange = () => {
      if (!this.abort.signal.aborted && pc.connectionState === "failed") this.onEnd("Ljudanslutningen bröts.");
    };
    const channel = pc.createDataChannel("oai-events");
    this.channel = channel;
    channel.onmessage = ({ data }) => this.event(data);
    channel.onclose = () => {
      if (!this.abort.signal.aborted) this.onEnd("Ljudanslutningen avslutades.");
    };
    await pc.setLocalDescription(await pc.createOffer());
    await waitForIce(pc, this.abort.signal);
    // Finish an in-flight allocation even after cancellation, so we receive the
    // token and can explicitly close the provider session if it was created.
    const res = await fetch(this.url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sdp: pc.localDescription?.sdp }), signal: AbortSignal.timeout(40_000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.voiceToken || !data?.sdp) throw new Error(data?.error ?? "Kunde inte starta röstsamtalet.");
    this.token = data.voiceToken;
    if (this.abort.signal.aborted) { await this.endOnServer(); return; }
    // Display the server's allocation. Use its clock if available so a student's
    // device clock cannot make a short remaining allowance expire early.
    const now = Date.now();
    const responseTime = Date.parse(res.headers.get("date") ?? "");
    const serverNow = Number.isFinite(responseTime) ? responseTime : now;
    const grantedMs = Number.isFinite(data.maxSeconds) ? Math.min(600, data.maxSeconds) * 1000 : 600_000;
    const leftMs = Number.isFinite(data.deadline) ? Math.min(grantedMs, data.deadline - serverNow) : grantedMs;
    this.idleMs = Number.isFinite(data.idleSeconds) ? data.idleSeconds * 1000 : 90_000;
    this.timing = {
      deadline: now + leftMs, idleDeadline: now + this.idleMs,
      remainingSeconds: Number.isFinite(data.remainingSeconds) ? data.remainingSeconds : undefined,
    };
    if (leftMs <= 0) throw new Error("Samtalstiden är slut.");
    this.timer = window.setTimeout(() => this.onEnd(leftMs <= 20_000
      ? "Samtalstiden är slut." : "Patienten kunde inte ansluta. Försök igen."), Math.min(20_000, leftMs));
    await pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
  }

  private endedMessage() {
    const now = Date.now() + 2000; // Allow for transport delay and clock rounding.
    if (this.timing && this.timing.deadline <= now) return "Samtalstiden är slut.";
    if (this.timing && this.timing.idleDeadline <= now) return "Samtalet avslutades eftersom vi inte hörde dig.";
    return "Röstsamtalet har avslutats. Du kan fortsätta intervjun i text.";
  }

  private event(raw: string) {
    let e;
    try { e = JSON.parse(raw); } catch { return; }
    if (e.type === "session.closed") {
      this.confirmed = true;
      this.confirmClose();
      if (!this.abort.signal.aborted) this.onEnd(this.endedMessage());
      return;
    }
    if (e.type === "session.started" && this.timing && !this.abort.signal.aborted) {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.onEnd("Samtalstiden är slut."), Math.max(0, this.timing.deadline - Date.now()));
      this.onReady();
      return;
    }
    if (e.type === "error") {
      if (!this.abort.signal.aborted) this.onEnd("Ett fel uppstod i rösttjänsten.");
      return;
    }
    const role = e.type === "session.input_transcript.delta" ? "user" :
      e.type === "session.output_transcript.delta" ? "assistant" : null;
    if (!role || typeof e.delta !== "string" || !Number.isFinite(e.start_ms) || !Number.isFinite(e.end_ms)) return;
    if (e.event_id && this.seen.has(e.event_id)) return;
    if (e.event_id) this.seen.add(e.event_id);
    if (role === "user" && e.delta.trim() && this.timing) {
      this.timing = { ...this.timing, idleDeadline: Date.now() + this.idleMs };
    }
    this.fragments.push({ role, text: e.delta, start: Math.max(0, Math.round(e.start_ms)), end: e.end_ms });
    if (!this.abort.signal.aborted) this.onCaptions();
  }

  private endOnServer() {
    this.serverCloseTask ??= fetch(this.url + "/end", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voiceToken: this.token }), keepalive: true, signal: AbortSignal.timeout(12_000),
    }).then((response) => {
      if (!response.ok) throw new Error("Rösttjänsten kunde inte bekräfta att samtalet avslutats.");
    });
    return this.serverCloseTask;
  }

  close() {
    this.closeTask ??= this.finish();
    return this.closeTask;
  }

  abandon() {
    // A navigating page may be frozen before the data channel confirms closure.
    if (this.token && !this.confirmed) void this.endOnServer().catch(() => {});
    void this.close().catch(() => {});
  }

  private async finish() {
    this.abort.abort();
    window.clearTimeout(this.timer);
    this.playbackLimit = this.playedMs();
    this.audio.pause();
    this.media?.getTracks().forEach((track) => track.stop());
    try {
      if (!this.confirmed && this.channel?.readyState === "open") {
        try {
          // The server's existing sideband receives the same session.closed.
          this.channel.send(JSON.stringify({ type: "session.close" }));
          await Promise.race([this.closed, new Promise((resolve) => window.setTimeout(resolve, 2200))]);
        } catch { /* The channel can disappear after the readiness check. */ }
      }
      if (!this.confirmed && this.token) await this.endOnServer();
    } finally {
      this.channel?.close();
      this.peer?.close();
      this.audio.srcObject = null;
    }
  }
}
