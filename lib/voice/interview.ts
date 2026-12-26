import "server-only";
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { ConversationMessage, SimulationBlock } from "@/lib/ai/patient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isVoicePilotEnabled } from "@/lib/voice/pilot";
import { LIVE_RATES, PRICING_VERSION, sekPerUsd } from "@/lib/costs/pricing";

export function voiceFailure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function voiceUser() {
  const { userId } = await auth();
  if (!userId) return voiceFailure("Logga in för att starta en röstintervju.", 401);
  if (!isVoicePilotEnabled(userId)) return voiceFailure("Röstintervjuer är inte aktiverade för ditt konto.", 403);
  if (!process.env.OPENAI_API_KEY) return voiceFailure("OpenAI är inte konfigurerat på servern.", 503);
  return userId;
}

export async function loadInterview(userId: string, sessionId: string) {
  const db = createServiceRoleClient();
  const { data: session, error } = await db.from("sessions").select("status, case_id")
    .eq("id", sessionId).eq("user_id", userId).maybeSingle();
  if (error) return voiceFailure("Kunde inte läsa intervjun.", 503);
  if (!session) return voiceFailure("Sessionen hittades inte.", 404);
  if (session.status !== "active") return voiceFailure("Sessionen är inte aktiv.", 409);

  const [patient, history] = await Promise.all([
    db.from("cases").select("simulation").eq("id", session.case_id).single(),
    db.from("messages").select("role,content").eq("session_id", sessionId)
      .in("role", ["user", "assistant"]).order("created_at", { ascending: true }),
  ]);
  if (patient.error || !patient.data || history.error) return voiceFailure("Kunde inte läsa patientfallet.", 503);
  const simulation = patient.data.simulation as SimulationBlock;
  const messages = (history.data ?? []) as ConversationMessage[];
  return { simulation, messages, db };
}

export async function voiceWorker(callId?: string) {
  const secret = process.env.VOICE_WORKER_SECRET;
  const origin = process.env.VOICE_WORKER_URL ??
    (process.env.NODE_ENV === "development" ? "http://127.0.0.1:8787" : "");
  if (!secret || secret.length < 32 || !origin) return false;
  try {
    const url = new URL(callId ? "/attach" : "/ready", origin);
    if (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return false;
    const response = await fetch(url, {
      method: callId ? "POST" : "GET",
      headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
      body: callId ? JSON.stringify({ callId }) : undefined,
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(callId ? 9000 : 3000),
    });
    return response.status === 204;
  } catch { return false; }
}

export function voiceLimits() {
  const minutes = Number(process.env.VOICE_MONTHLY_MINUTES ?? 30);
  const budget = Number(process.env.VOICE_MONTHLY_BUDGET_SEK ?? 500);
  if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 44640 ||
      !Number.isFinite(budget) || budget < 0) return null;
  return { minutes, budget };
}

export async function reserveVoiceStart(db: ReturnType<typeof createServiceRoleClient>, userId: string, sessionId: string) {
  const limits = voiceLimits();
  const unavailable = () => voiceFailure("Kunde inte kontrollera röstgränsen.", 503);
  if (!limits) return unavailable();
  const { data, error } = await db.rpc("reserve_voice_call", {
    p_user_id: userId, p_session_id: sessionId, p_monthly_seconds: limits.minutes * 60, p_budget_sek: limits.budget,
    p_active_price: LIVE_RATES.active_per_minute, p_standby_price: LIVE_RATES.standby_per_minute,
    p_fx: sekPerUsd(), p_version: PRICING_VERSION,
  }).abortSignal(AbortSignal.timeout(3500));
  if (error || !data) return unavailable();
  switch (data.error) {
    case "busy": return voiceFailure("Du har redan ett pågående röstsamtal. Avsluta det först.", 409);
    case "daily": return voiceFailure("Du har nått pilotens gräns på tio samtalsstarter per dag.", 429);
    case "monthly": return voiceFailure("Din röstsamtalstid är slut för den här månaden. Du kan fortsätta skriva.", 429);
    case "budget": return voiceFailure("Månadens gemensamma röstbudget är slut. Du kan fortsätta skriva.", 429);
    case "session": return voiceFailure("Sessionen är inte aktiv.", 409);
  }
  if (typeof data.id !== "string" || !Number.isInteger(data.maxSeconds) ||
      data.maxSeconds < 15 || data.maxSeconds > 600) return unavailable();
  return data as { id: string; maxSeconds: number; remainingSeconds: number };
}
