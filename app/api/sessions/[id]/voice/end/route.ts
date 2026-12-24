import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import WebSocket from "ws";
import { verifyVoiceToken } from "@/lib/voice/token";
import { recordVoiceFinal } from "@/lib/costs/ledger";

// Close over a short-lived authenticated sideband so the server can receive
// final usage directly. Do not rely on saving the optional transcript.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return new Response(null, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const call = typeof body?.voiceToken === "string" && verifyVoiceToken(body.voiceToken, userId, id);
  if (!call) return new Response(null, { status: 403 });

  const result = await new Promise<{ closed: boolean; usage?: unknown }>((resolve) => {
    const url = "wss://api.openai.com/v1/live/sessions/" + encodeURIComponent(call.liveSessionId) + "/attach";
    const socket = new WebSocket(url, { headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY }, handshakeTimeout: 5000 });
    const timer = setTimeout(() => { socket.terminate(); resolve({ closed: false }); }, 6000);
    const finish = (closed: boolean, usage?: unknown) => { clearTimeout(timer); resolve({ closed, usage }); };
    socket.once("open", () => socket.send(JSON.stringify({ type: "session.close" })));
    socket.on("message", (data) => {
      try {
        const event = JSON.parse(data.toString());
        if (event.type === "session.closed") {
          finish(true, event.usage);
          socket.close();
        }
      } catch { /* Ignore unrelated frames. */ }
    });
    socket.once("unexpected-response", (_request, res) => {
      res.resume();
      finish(res.statusCode === 404 || res.statusCode === 410);
      socket.terminate();
    });
    socket.once("error", () => finish(false));
    socket.once("close", () => finish(false));
  });
  if (result.usage) await recordVoiceFinal(call, result.usage);
  return result.closed ? new Response(null, { status: 204 }) :
    NextResponse.json({ error: "Rösttjänsten kunde inte bekräfta att samtalet avslutats." }, { status: 502 });
}
