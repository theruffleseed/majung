// Unified production server for hosts that expose a single Node.js app
// (for example CloudLinux Passenger / cPanel). It serves the Next.js web app
// and the Colyseus game server on one HTTP port and one hostname, so browser
// requests, matchmaking and WebSocket upgrades all share the same origin.
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");

process.env.NODE_ENV ??= "production";
try {
  if (typeof process.loadEnvFile === "function") {
    process.loadEnvFile(process.env.MAJUNG_ENV_FILE || path.join(repoRoot, ".env"));
  }
} catch (error) {
  if (error?.code !== "ENOENT") console.warn("[maju-ng] could not load .env:", error?.message ?? error);
}

const port = Number(process.env.PORT) || 3000;
const hostname = process.env.HOST || "127.0.0.1";

// The game server and workspace packages are TypeScript source; tsx registers
// the loader so the unified server can import them from plain Node.
const { register } = await import("tsx/esm/api");
register();
const { createGameServer } = await import("../game-server/src/app.ts");
const { default: next } = await import("next");

const nextApp = next({ dev: false, dir: here, hostname, port });
await nextApp.prepare();
const handleNext = nextApp.getRequestHandler();

const httpServer = http.createServer();
const game = createGameServer({
  httpServer,
  webAppUrl: process.env.WEB_APP_URL,
  fallback: (req, res) => handleNext(req, res),
});

await game.server.listen(port, hostname);
console.log(`[maju-ng] serving web and game server on http://${hostname}:${port}`);

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`[maju-ng] ${signal} received, shutting down`);
  try {
    await game.server.gracefullyShutdown(false);
  } catch (error) {
    console.error("[maju-ng] shutdown error:", error);
  }
  await game.persistence.close?.();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
