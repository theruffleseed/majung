import { createGameServer } from "./app";
import { createPersistenceFromEnv } from "./persistence";

const port = Number(process.env.PORT ?? 2567);
const host = process.env.HOST ?? "0.0.0.0";

const persistence = await createPersistenceFromEnv();
const { server } = createGameServer({ persistence });
await server.listen(port, host);
console.log(`[maju-ng] game server listening on http://${host}:${port}`);

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[maju-ng] ${signal} received, shutting down`);
  try {
    await server.gracefullyShutdown(false);
  } catch (error) {
    console.error("[maju-ng] shutdown error:", error);
  }
  await persistence.close?.();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
