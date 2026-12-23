import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import WebSocket from "ws";
import { verifyVoiceToken } from "@/lib/voice/token";

// Usually the primary WebRTC channel gets session.closed. This fallback also
// works when a browser loses its media connection after allocating the call.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return new Response(null, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const call = typeof body?.voiceToken === "string" && verifyVoiceToken(body.voiceToken, userId, id);
  if (!call) return new Response(null, { status: 403 });

  const closed = await new Promise<boolean>((resolve) => {
    const url = "wss://api.openai.com/v1/live/sessions/" + encodeURIComponent(call.liveSessionId) + "/attach";
    const socket = new WebSocket(url, { headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY }, handshakeTimeout: 5000 });
    const timer = setTimeout(() => { socket.terminate(); resolve(false); }, 8000);
    const finish = (ok: boolean) => { clearTimeout(timer); resolve(ok); };
    socket.once("open", () => socket.send(JSON.stringify({ type: "session.close" })));
    socket.on("message", (data) => {
      try {
        if (JSON.parse(data.toString()).type === "session.closed") {
          finish(true);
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
  return closed ? new Response(null, { status: 204 }) :
    NextResponse.json({ error: "Rösttjänsten kunde inte bekräfta att samtalet avslutats." }, { status: 502 });
}
