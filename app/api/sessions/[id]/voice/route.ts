import { NextResponse } from "next/server";
import { buildPatientSystemPrompt, getSpeaker } from "@/lib/ai/patient-prompt";
import { voiceUser, loadInterview, reserveVoiceStart, voiceWorker, voiceFailure as failure } from "@/lib/voice/interview";
import { liveVoiceFor } from "@/lib/voice/live-voice";
import { signVoiceToken } from "@/lib/voice/token";
import { recordVoiceFailure } from "@/lib/costs/ledger";
import { LIVE_MODEL } from "@/lib/costs/pricing";
import { closeLiveSession } from "@/lib/voice/close";
import { updateCall, liveUsage } from "@/voice-worker/usage.mjs";

export const maxDuration = 60;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await voiceUser();
  if (userId instanceof Response) return userId;
  const body = await request.json().catch(() => null);
  if (typeof body?.sdp !== "string" || !body.sdp.startsWith("v=0") || body.sdp.length > 65_536) {
    return failure("Ogiltigt anslutningsunderlag för ljud.", 400);
  }
  const { id: sessionId } = await params;
  const interview = await loadInterview(userId, sessionId);
  if (interview instanceof Response) return interview;
  const { db, simulation, messages } = interview;
  const hasInterview = messages.some((m) => m.role === "user");
  const greeting = hasInterview
    ? "Fortsätt där intervjun slutade. Kom ihåg hur du blev bemött och låt studenten ta nästa tur."
    : "Börja med följande replik på svenska och lämna sedan ordet till studenten: " + simulation.opening_message;
  const unavailable = () => failure("Rösttjänstens samtalskontroll är inte tillgänglig. Du kan fortsätta skriva.", 503);
  if (!await voiceWorker()) return unavailable();
  const quota = await reserveVoiceStart(db, userId, sessionId);
  if (quota instanceof Response) return quota;

  let requestId: string | null = null;
  let liveSessionId: string | null = null;
  let released = false;
  let rejected = false;
  try {
    const response = await fetch("https://api.openai.com/v1/live/sessions", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        session: {
          model: LIVE_MODEL, store: false, delegation: { type: "client" },
          client: { data_channel: {
            allowed_client_events: ["session.close"],
            allowed_server_events: [
              "session.started", "session.input_transcript.delta", "session.output_transcript.delta",
              "session.closed", "error",
            ].map((type) => ({ type })),
          } },
          audio: { output: { voice: liveVoiceFor(getSpeaker(simulation)) } },
          instructions: (buildPatientSystemPrompt(simulation, true) +
            "\nPrata naturlig svenska. Använd inga verktyg eller delegeringar.").slice(0, 16384),
          input: [
            ...messages.slice(-120).map((m) => ({
              type: "message", role: m.role,
              content: [{ type: m.role === "user" ? "input_text" : "output_text", text: m.content }],
            })),
            { type: "message", role: "developer", content: [{ type: "input_text", text: greeting }] },
          ],
        },
        transport: { type: "webrtc", sdp: body.sdp },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    requestId = response.headers.get("x-request-id");
    if (!response.ok) {
      rejected = true;
      console.warn("OpenAI Live session setup failed", response.status, requestId);
      return failure(response.status === 401 || response.status === 403 || response.status === 404
        ? "Kontrollera att serverns OpenAI-projekt har tillgång till GPT-Live-1.1."
        : "OpenAI kunde inte starta röstsamtalet. Försök igen senare.", 502);
    }
    const result = await response.json();
    liveSessionId = typeof result?.session?.id === "string" ? result.session.id : null;
    const sdp = result?.transport?.sdp;
    const startedAt = Date.now();
    if (!liveSessionId || typeof sdp !== "string") {
      return failure("Rösttjänsten returnerade ett ogiltigt anslutningssvar.", 502);
    }
    const binding = await db.rpc("bind_voice_call", {
      p_id: quota.id, p_live_id: liveSessionId, p_request_id: requestId, p_model: LIVE_MODEL,
    }).abortSignal(AbortSignal.timeout(3000));
    const deadline = Date.parse(binding.data);
    if (binding.error || !Number.isFinite(deadline) || !await voiceWorker(quota.id) ||
        request.signal.aborted || deadline <= Date.now()) return unavailable();
    const voiceToken = signVoiceToken({ callId: quota.id, sessionId, userId, liveSessionId, startedAt });
    const answer = NextResponse.json({
      sdp, liveSessionId, voiceToken, deadline, idleSeconds: 90,
      maxSeconds: quota.maxSeconds, remainingSeconds: quota.remainingSeconds,
    }, { headers: { "Cache-Control": "no-store" } });
    released = true;
    return answer;
  } catch {
    return failure("Kunde inte ansluta till OpenAI. Försök igen.", 502);
  } finally {
    if (!released) {
      if (liveSessionId) {
        const result = await closeLiveSession(liveSessionId);
        const usage = liveUsage(result.usage);
        if (result.closed) await updateCall(db, quota.id, usage ? "final" : "gone", usage, "setup_failed");
      } else {
        await recordVoiceFailure(sessionId, requestId);
      }
      // Only affects unbound reservations. A bound call remains held until
      // the worker confirms its closure, even if a setup request timed out.
      await updateCall(db, quota.id, rejected ? "failed" : "uncertain", null, "setup_failed");
    }
  }
}
