import "server-only";
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { ConversationMessage, SimulationBlock } from "@/lib/ai/patient";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isVoicePilotEnabled } from "@/lib/voice/pilot";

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

export async function reserveVoiceStart(db: ReturnType<typeof createServiceRoleClient>, userId: string) {
  const quota = await db.rpc("increment_usage", {
    p_user_id: userId, p_period: "voice-" + new Date().toISOString().slice(0, 10), p_limit: 10,
  });
  if (quota.error) return voiceFailure("Kunde inte kontrollera röstgränsen.", 503);
  if (quota.data === -1) return voiceFailure("Du har nått pilotens gräns på tio samtalsstarter per dag.", 429);
  return null;
}
