import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { closeLiveSession } from "@/lib/voice/close";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { liveUsage, updateCall } from "@/voice-worker/usage.mjs";
import { verifyVoiceToken } from "@/lib/voice/token";

// Close over a short-lived authenticated sideband so the server can receive
// final usage directly. Do not rely on saving the optional transcript.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return new Response(null, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const call = typeof body?.voiceToken === "string" && verifyVoiceToken(body.voiceToken, userId, id);
  if (!call) return new Response(null, { status: 403 });

  const result = await closeLiveSession(call.liveSessionId);
  const usage = liveUsage(result.usage);
  if (call.callId && result.closed) {
    await updateCall(createServiceRoleClient(), call.callId, usage ? "final" : "gone", usage, "fallback");
  }
  return result.closed ? new Response(null, { status: 204 }) :
    NextResponse.json({ error: "Rösttjänsten kunde inte bekräfta att samtalet avslutats." }, { status: 502 });
}
