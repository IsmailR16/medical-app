import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

interface VoiceCall {
  callId?: string;
  userId: string;
  sessionId: string;
  liveSessionId: string;
  startedAt: number;
}

function signature(payload: string) {
  return createHmac("sha256", process.env.OPENAI_API_KEY!)
    .update("diagnostika-voice-v1.").update(payload).digest();
}

export function signVoiceToken(call: VoiceCall): string {
  const payload = Buffer.from(JSON.stringify(call)).toString("base64url");
  return payload + "." + signature(payload).toString("base64url");
}

export function verifyVoiceToken(token: string, userId: string, sessionId: string): VoiceCall | null {
  if (!process.env.OPENAI_API_KEY || !token || token.length > 4096) return null;
  try {
    const [payload, sig, extra] = token.split(".");
    if (!sig || extra !== undefined) return null;
    const supplied = Buffer.from(sig, "base64url");
    // Buffer decoding tolerates trailing punctuation. Accept only the encoding we issue.
    if (supplied.toString("base64url") !== sig) return null;
    const expected = signature(payload);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    const call: VoiceCall = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    // Live tokens have always been untagged. Exclude tokens from retired pilots.
    if ("mode" in call) return null;
    // Keep retrying a failed transcript save possible after the audio connection closes.
    if (call.sessionId !== sessionId || call.userId !== userId ||
      Date.now() - call.startedAt > 24 * 60 * 60_000) return null;
    return call;
  } catch {
    return null;
  }
}
