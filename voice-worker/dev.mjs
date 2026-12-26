// One local command, one ephemeral worker secret. No credentials in files,
// command arguments, browser code or terminal output.
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const port = process.env.VOICE_WORKER_PORT ?? "8787";
const env = {
  ...process.env,
  VOICE_WORKER_SECRET: randomBytes(32).toString("hex"),
  VOICE_WORKER_URL: "http://127.0.0.1:" + port,
};
const worker = spawn(process.execPath, ["voice-worker/server.mjs"], {
  env: { ...env, PORT: port, VOICE_WORKER_HOST: "127.0.0.1" }, stdio: "inherit",
});
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const web = spawn(process.execPath, [next, "dev", ...process.argv.slice(2)], { env, stdio: "inherit" });
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code ?? 0;
  for (const child of [web, worker]) if (child.exitCode === null) child.kill();
}
web.once("exit", stop);
worker.once("exit", stop);
process.once("SIGINT", () => stop(0));
process.once("SIGTERM", () => stop(0));
