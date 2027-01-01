import assert from "node:assert/strict";
import http from "node:http";
import { describe, it } from "node:test";
import { Client } from "@colyseus/sdk";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import { PROTOCOL_VERSION } from "@maju-ng/shared-types";
import { createGameServer } from "../src/app";

describe("unified HTTP server mode", () => {
  it("serves game routes, shared WebSocket matchmaking and a fallback handler on one server", async () => {
    const httpServer = http.createServer();
    const game = createGameServer({
      greet: false,
      httpServer,
      fallback: (req, res) => {
        res.statusCode = 200;
        res.setHeader("content-type", "text/plain");
        res.end(`fallback:${req.url}`);
      },
    });
    await game.server.listen(0, "127.0.0.1");
    const address = game.transport.server?.address() as { port: number } | undefined;
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;

    try {
      const health = await fetch(`${base}/health`);
      assert.equal(health.status, 200);
      const healthBody = (await health.json()) as { ok?: boolean };
      assert.equal(healthBody.ok, true);

      const page = await fetch(`${base}/some-page?x=1`);
      assert.equal(page.status, 200);
      assert.equal(await page.text(), "fallback:/some-page?x=1");

      // The Colyseus matchmaking POST and WebSocket upgrade share the same port.
      const client = new Client(base);
      const room = await client.create("majung", {
        playerId: "unified_test_0001",
        name: "Unified",
        avatar: DEFAULT_AVATAR,
        protocolVersion: PROTOCOL_VERSION,
      });
      const welcome: any = await new Promise((resolve, reject) => {
        room.onMessage("welcome", resolve);
        room.send("sync", {});
        setTimeout(() => reject(new Error("welcome timeout")), 4000);
      });
      assert.equal(welcome.seat, 0);
      assert.equal(welcome.room.code, room.roomId);
      await room.leave(true);
    } finally {
      await game.server.gracefullyShutdown(false).catch(() => {});
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  });
});
