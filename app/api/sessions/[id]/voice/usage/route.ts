import { auth } from "@clerk/nextjs/server";
import { recordVoiceProgress } from "@/lib/costs/ledger";
import { verifyVoiceToken } from "@/lib/voice/token";

// Checkpoints are provisional. Do not accept final status, rates, model, cost
// or call identity from the client. A signed allocation binds all updates.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return new Response(null, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const call = typeof body?.voiceToken === "string" && verifyVoiceToken(body.voiceToken, userId, id);
  if (!call) return new Response(null, { status: 403 });
  const valid = await recordVoiceProgress(call, body.seconds);
  return new Response(null, { status: valid ? 204 : 400 });
}
