import { NextResponse } from "next/server";
import { buildPatientSystemPrompt, getSpeaker } from "@/lib/ai/patient-prompt";
import { voiceUser, loadInterview, reserveVoiceStart, voiceFailure as failure } from "@/lib/voice/interview";
import { liveVoiceFor } from "@/lib/voice/live-voice";
import { signVoiceToken } from "@/lib/voice/token";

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
  const quota = await reserveVoiceStart(db, userId);
  if (quota) return quota;

  try {
    const response = await fetch("https://api.openai.com/v1/live/sessions", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        session: {
          model: "gpt-live-1.1", store: false, delegation: { type: "client" },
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
    if (!response.ok) {
      console.warn("OpenAI Live session setup failed", response.status, response.headers.get("x-request-id"));
      return failure(response.status === 401 || response.status === 403 || response.status === 404
        ? "Kontrollera att serverns OpenAI-projekt har tillgång till GPT-Live-1.1."
        : "OpenAI kunde inte starta röstsamtalet. Försök igen senare.", 502);
    }
    const result = await response.json();
    const liveSessionId = result.session?.id;
    const sdp = result.transport?.sdp;
    if (typeof liveSessionId !== "string" || typeof sdp !== "string") {
      return failure("Rösttjänsten returnerade ett ogiltigt anslutningssvar.", 502);
    }
    const voiceToken = signVoiceToken({ sessionId, userId, liveSessionId, startedAt: Date.now() });
    return NextResponse.json({ sdp, liveSessionId, voiceToken }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return failure("Kunde inte ansluta till OpenAI. Försök igen.", 502);
  }
}
