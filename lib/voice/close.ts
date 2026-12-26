import "server-only";
import WebSocket from "ws";

// Emergency cleanup only, e.g. if allocation succeeded but attachment failed.
export async function closeLiveSession(liveSessionId: string) {
  return new Promise<{ closed: boolean; usage?: unknown }>((resolve) => {
    const url = "wss://api.openai.com/v1/live/sessions/" + encodeURIComponent(liveSessionId) + "/attach";
    const socket = new WebSocket(url, {
      headers: { Authorization: "Bearer " + process.env.OPENAI_API_KEY }, handshakeTimeout: 4500,
    });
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
  }).catch(() => ({ closed: false, usage: undefined }));
}
