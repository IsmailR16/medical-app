import { createHash } from "node:crypto";
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { MessageRow } from "@/lib/db/dashboard";
import { detectRealPatientData, SAFETY_WARNING } from "@/lib/safety/real-patient-detection";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { verifyVoiceToken } from "@/lib/voice/token";

const MAX_TURNS = 480;
const MAX_SESSION_CHARACTERS = 48_000;
const MAX_BODY_BYTES = 192_000;
const MESSAGE_FIELDS = "id, role, content, created_at, clinical_data_type";

const payloadSchema = z.object({
  voiceToken: z.string().min(1).max(4096),
  turns: z.array(z.object({
    sequence: z.number().int().min(0).max(MAX_TURNS - 1),
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(2000),
    offsetMs: z.number().int().min(0).max(30 * 60_000).optional(),
  })).min(1).max(MAX_TURNS),
});

type Turn = z.infer<typeof payloadSchema>["turns"][number];

// Messages already have a UUID primary key. Use a call-scoped UUIDv8 so
// replaying the same turn after a network failure cannot insert it twice.
function messageId(sessionId: string, callId: string, sequence: number, warning = false) {
  const hash = createHash("sha256")
    .update(JSON.stringify(["voice", sessionId, callId, sequence, warning]))
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x80;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const h = hash.subarray(0, 16).toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function prepareTurn(sessionId: string, callId: string, startedAt: number, turn: Turn) {
  const detection = detectRealPatientData(turn.content);
  const timestamp = new Date(startedAt + (turn.offsetMs ?? 0)).toISOString().slice(0, -1);
  function row(role: MessageRow["role"], content: string, warning = false): MessageRow {
    // Grading reads messages in created_at order. PostgreSQL's microseconds
    // also order turns sharing the same millisecond, including their warnings.
    const micros = String(turn.sequence * 2 + Number(warning)).padStart(3, "0");
    return {
      id: messageId(sessionId, callId, turn.sequence, warning),
      role,
      content,
      created_at: `${timestamp}${micros}Z`,
      clinical_data_type: null,
    };
  }
  if (detection.level === "strong") {
    return [row("system", "En del av röstintervjun utelämnades från utskriften eftersom den kan innehålla identifierande patientuppgifter. Använd endast fiktiva uppgifter.")];
  }
  const messages = [row(turn.role, turn.content)];
  if (turn.role === "user" && detection.level === "weak" && detection.reason) {
    messages.push(row("system", SAFETY_WARNING.weak(detection.reason), true));
  }
  return messages;
}

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return failure("Ej autentiserad.", 401);
  const { id: sessionId } = await params;
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
    return failure("Röstutskriften är för lång.", 413);
  }
  let payload: z.infer<typeof payloadSchema>;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) return failure("Röstutskriften är för lång.", 413);
    payload = payloadSchema.parse(JSON.parse(text));
  } catch {
    return failure("Ogiltig röstutskrift.", 400);
  }
  const call = verifyVoiceToken(payload.voiceToken, userId, sessionId);
  if (!call) return failure("Röstsamtalet är ogiltigt eller har gått ut.", 403);
  const { turns } = payload;
  const first = turns[0];
  if (turns.some((t, i) => t.sequence !== first.sequence + i ||
    (i > 0 && (t.offsetMs ?? 0) < (turns[i - 1].offsetMs ?? 0)))) {
    return failure("Replikerna måste skickas i tidsordning.", 400);
  }

  const db = createServiceRoleClient();
  const sessionQuery = () => db.from("sessions")
    .select(`status, messages(${MESSAGE_FIELDS})`)
    .eq("id", sessionId).eq("user_id", userId).maybeSingle();
  const { data: session, error: lookupError } = await sessionQuery();
  if (lookupError) return failure("Kunde inte läsa intervjun.", 503);
  if (!session) return failure("Sessionen hittades inte.", 404);
  const history = session.messages as MessageRow[];
  const saved = new Map(history.map((m) => [m.id, m]));
  if (first.sequence > 0 && !saved.has(messageId(sessionId, call.liveSessionId, first.sequence - 1))) {
    return failure("En tidigare del av utskriften behöver sparas först.", 409);
  }
  const expected = turns.flatMap((t) => prepareTurn(sessionId, call.liveSessionId, call.startedAt, t));
  const conflicts = () => expected.some((m) => {
    const existing = saved.get(m.id);
    return existing && (existing.role !== m.role || existing.content !== m.content);
  });
  if (conflicts()) return failure("Utskriften skiljer sig från de redan sparade replikerna.", 409);
  const missing = expected.filter((m) => !saved.has(m.id));

  if (missing.length) {
    if (session.status !== "active") return failure("Sessionen är inte aktiv.", 409);
    const characterCount = expected.reduce((count, m) => count + m.content.length, 0);
    if (characterCount > MAX_SESSION_CHARACTERS) return failure("Utskriften är för lång. Ta med färre repliker.", 413);

    const { data: inserted, error } = await db.from("messages")
      .upsert(missing.map((m) => ({ ...m, session_id: sessionId })), { onConflict: "id", ignoreDuplicates: true })
      .select(MESSAGE_FIELDS);
    if (error || !inserted) return failure("Kunde inte spara röstutskriften. Försök igen.", 503);
    for (const row of inserted as MessageRow[]) saved.set(row.id, row);
    if (inserted.length < missing.length) {
      // Another request committed the same message(s) between read and insert.
      const { data, error: readError } = await sessionQuery();
      if (readError || !data) return failure("Kunde inte verifiera röstutskriften. Försök igen.", 503);
      for (const row of data.messages as MessageRow[]) saved.set(row.id, row);
      if (conflicts()) return failure("Utskriften skiljer sig från de redan sparade replikerna.", 409);
    }
  }
  if (expected.some((m) => !saved.has(m.id))) return failure("Kunde inte verifiera röstutskriften. Försök igen.", 503);
  return NextResponse.json({ messages: expected.map((m) => saved.get(m.id)) });
}
